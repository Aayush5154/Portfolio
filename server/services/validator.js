import { z } from 'zod';

/**
 * Raw input schemas are deliberately tolerant of nulls and missing keys,
 * because LLMs often use null for "not present". Shapes stay strict.
 * A second cleaning pass produces the canonical portfolio data.
 */
const text = (max) =>
  z.preprocess((value) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    return value;
  }, z.string().max(max));

const listOf = (itemSchema, max) =>
  z.preprocess(
    (value) => {
      if (value === null || value === undefined) return [];
      return Array.isArray(value) ? value : [value];
    },
    z.array(itemSchema).max(max)
  );

const textList = (itemMax, max) => listOf(text(itemMax), max);

const linkSchema = z.preprocess(
  (value) => (typeof value === 'string' ? { label: '', url: value } : value),
  z.object({
    label: text(120),
    url: text(2000),
  })
);

const contactSchema = z.preprocess(
  (value) => (value === null || value === undefined ? {} : value),
  z.object({
    email: text(254),
    phone: text(60),
    location: text(160),
    links: listOf(linkSchema, 15),
  })
);

const educationItemSchema = z.object({
  institution: text(200),
  degree: text(200),
  field: text(200),
  startDate: text(60),
  endDate: text(60),
  grade: text(80),
});

const experienceItemSchema = z.object({
  company: text(200),
  role: text(200),
  startDate: text(60),
  endDate: text(60),
  location: text(160),
  bullets: textList(1200, 40),
});

const skillsSchema = z.preprocess(
  (value) => (value === null || value === undefined ? {} : value),
  z.record(z.string(), textList(100, 80))
);

const projectItemSchema = z.object({
  title: text(200),
  description: text(4000),
  techStack: textList(100, 50),
  links: listOf(linkSchema, 10),
});

const certificationItemSchema = z.object({
  title: text(240),
  issuer: text(200),
  date: text(80),
});

export const resumeSchema = z.object({
  name: text(200),
  headline: text(240),
  about: text(10_000),
  contact: contactSchema,
  education: listOf(educationItemSchema, 30),
  experience: listOf(experienceItemSchema, 40),
  skills: skillsSchema,
  projects: listOf(projectItemSchema, 40),
  certifications: listOf(certificationItemSchema, 50),
  achievements: textList(800, 60),
});

/** Collapse whitespace and trim. All display text passes through this. */
export function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function cleanEmail(value) {
  const email = cleanText(value).replace(/^mailto:/i, '');
  return EMAIL_RE.test(email) ? email : '';
}

function cleanPhone(value) {
  const phone = cleanText(value).replace(/^tel:/i, '');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return /^[+()\-.\s\d]+$/.test(phone) ? phone : '';
}

/**
 * Accept only absolute http(s) URLs. Bare domains such as "linkedin.com/in/x"
 * get an https:// prefix. Every other scheme (javascript:, data:, etc.) is rejected.
 */
export function normalizeHttpUrl(value) {
  let raw = cleanText(value);
  if (!raw) return '';

  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    raw = `https://${raw.replace(/^\/+/, '')}`;
  }

  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || !url.hostname.includes('.')) return '';
    return url.href;
  } catch {
    return '';
  }
}

const LINK_LABELS = [
  [/linkedin\./i, 'LinkedIn'],
  [/github\./i, 'GitHub'],
  [/gitlab\./i, 'GitLab'],
  [/behance\./i, 'Behance'],
  [/dribbble\./i, 'Dribbble'],
  [/medium\./i, 'Medium'],
  [/leetcode\./i, 'LeetCode'],
  [/kaggle\./i, 'Kaggle'],
  [/huggingface\./i, 'Hugging Face'],
];

function looksLikeUrl(value) {
  return /^(?:https?:\/\/|www\.)|^[\w.-]+\.[a-z]{2,}\//i.test(value) || /\s/.test(value) === false && /\.(com|dev|io|net|org|co)\b/i.test(value);
}

/** Build a useful label without inventing anything: use the text, or derive it from the URL. */
export function deriveLinkLabel(url, providedLabel = '') {
  const label = cleanText(providedLabel);
  if (label && label.length <= 100 && !looksLikeUrl(label) && !label.includes('@')) return label;

  for (const [pattern, name] of LINK_LABELS) {
    if (pattern.test(url)) return name;
  }

  try {
    const hostname = new URL(url).hostname.replace(/^www\./i, '');
    return hostname || 'Website';
  } catch {
    return 'Website';
  }
}

/** Comparison key for URL deduplication; treats www.example.com and example.com as the same host. */
export function httpUrlKey(value) {
  try {
    const url = value instanceof URL ? value : new URL(String(value ?? ''));
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const port = url.port ? `:${url.port}` : '';
    const path = url.pathname.replace(/\/+$/, '');
    return `${url.protocol}//${host}${port}${path}${url.search}${url.hash}`.toLowerCase();
  } catch {
    return String(value ?? '').replace(/\/+$/, '').toLowerCase();
  }
}

function cleanLinks(links) {
  const seen = new Set();
  const result = [];

  for (const link of links) {
    const url = normalizeHttpUrl(link.url);
    if (!url) continue;

    const key = httpUrlKey(url);
    if (seen.has(key)) continue;
    seen.add(key);

    result.push({ label: deriveLinkLabel(url, link.label), url });
  }

  return result;
}

function uniqueStrings(values, { caseInsensitive = true } = {}) {
  const seen = new Set();
  const result = [];

  for (const value of values) {
    const cleaned = cleanText(value);
    if (!cleaned) continue;

    const key = caseInsensitive ? cleaned.toLowerCase() : cleaned;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

/** Copy only non-empty fields, which drops empty keys from list items. */
function compactObject(object) {
  const result = {};
  for (const [key, value] of Object.entries(object)) {
    if (Array.isArray(value)) {
      if (value.length > 0) result[key] = value;
    } else if (typeof value === 'string') {
      if (value.trim()) result[key] = value;
    } else if (value !== undefined && value !== null) {
      result[key] = value;
    }
  }
  return result;
}

function uniqueObjects(items) {
  const seen = new Set();
  const result = [];

  for (const item of items) {
    const key = JSON.stringify(item).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }

  return result;
}

function cleanEducation(items) {
  const cleaned = items.map((item) =>
    compactObject({
      institution: cleanText(item.institution),
      degree: cleanText(item.degree),
      field: cleanText(item.field),
      startDate: cleanText(item.startDate),
      endDate: cleanText(item.endDate),
      grade: cleanText(item.grade),
    })
  );
  return uniqueObjects(cleaned.filter((item) => Object.keys(item).length > 0));
}

function cleanExperience(items) {
  const cleaned = items.map((item) =>
    compactObject({
      company: cleanText(item.company),
      role: cleanText(item.role),
      startDate: cleanText(item.startDate),
      endDate: cleanText(item.endDate),
      location: cleanText(item.location),
      bullets: uniqueStrings(item.bullets),
    })
  );
  return uniqueObjects(cleaned.filter((item) => Object.keys(item).length > 0));
}

function cleanSkills(skills) {
  const groups = new Map();

  for (const [rawCategory, rawItems] of Object.entries(skills)) {
    const category = cleanText(rawCategory).slice(0, 80);
    if (!category) continue;

    const items = uniqueStrings(rawItems).slice(0, 80);
    if (items.length === 0) continue;

    // Merge categories that differ only by casing, keeping the first spelling.
    const key = category.toLowerCase();
    if (!groups.has(key)) groups.set(key, { category, items: [] });

    const group = groups.get(key);
    const existing = new Set(group.items.map((value) => value.toLowerCase()));
    for (const item of items) {
      if (!existing.has(item.toLowerCase())) {
        existing.add(item.toLowerCase());
        group.items.push(item);
      }
    }
  }

  // Object.fromEntries defines own data properties, so keys like "__proto__" stay harmless.
  return Object.fromEntries([...groups.values()].map((group) => [group.category, group.items]));
}

function cleanProjects(items) {
  const cleaned = items.map((item) =>
    compactObject({
      title: cleanText(item.title),
      description: cleanText(item.description),
      techStack: uniqueStrings(item.techStack),
      links: cleanLinks(item.links),
    })
  );
  return uniqueObjects(cleaned.filter((item) => Object.keys(item).length > 0));
}

function cleanCertifications(items) {
  const cleaned = items
    .map((item) =>
      compactObject({
        title: cleanText(item.title),
        issuer: cleanText(item.issuer),
        date: cleanText(item.date),
      })
    )
    // A certification needs a name; issuer and date are optional.
    .filter((item) => Boolean(item.title));
  return uniqueObjects(cleaned);
}

/** Trim, deduplicate, remove empty items and reject unsafe URLs. */
export function cleanResumeData(input) {
  const contact = input.contact;
  const email = cleanEmail(contact.email);
  const phone = cleanPhone(contact.phone);
  const experience = cleanExperience(input.experience);

  return {
    name: cleanText(input.name),
    // The stated title wins. If the resume/model did not give one, use the most recent role.
    headline: cleanText(input.headline) || experience[0]?.role || '',
    about: cleanText(input.about),
    contact: {
      email,
      phone,
      location: cleanText(contact.location),
      links: cleanLinks(contact.links),
    },
    education: cleanEducation(input.education),
    experience,
    skills: cleanSkills(input.skills),
    projects: cleanProjects(input.projects),
    certifications: cleanCertifications(input.certifications),
    achievements: uniqueStrings(input.achievements),
  };
}

/** Validate an unknown object with zod, then clean it. Throws ZodError on a shape mismatch. */
export function validateAndCleanResume(input) {
  return cleanResumeData(resumeSchema.parse(input));
}

/** True when at least one piece of portfolio content exists. */
export function hasMeaningfulContent(data) {
  return Boolean(
    data.name ||
      data.headline ||
      data.about ||
      data.contact.email ||
      data.contact.phone ||
      data.contact.location ||
      data.contact.links.length ||
      data.education.length ||
      data.experience.length ||
      Object.keys(data.skills).length ||
      data.projects.length ||
      data.certifications.length ||
      data.achievements.length
  );
}

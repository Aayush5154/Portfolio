import { cleanText, httpUrlKey, normalizeHttpUrl, validateAndCleanResume } from './validator.js';
import { extractUrlsFromText, stripUrls } from '../utils/links.js';

/**
 * Deterministic resume parser used when no LLM is configured, or when the LLM fails.
 * It only copies text that appears in the PDF. Nothing is inferred or rewritten.
 */

const EMAIL_SOURCE = String.raw`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`;
const PHONE_CANDIDATE_SOURCE = String.raw`\+?\d[\d \t().-]{7,}\d`;

const MONTH_SOURCE = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)`;
const DATE_TOKEN_SOURCE = String.raw`(?:${MONTH_SOURCE}\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4})`;
const DATE_RANGE_RE = new RegExp(
  String.raw`(${DATE_TOKEN_SOURCE})\s*(?:-|–|—|to|through)\s*(${DATE_TOKEN_SOURCE}|Present|Current|Now)`,
  'i'
);
const DATE_ANY_RE = new RegExp(DATE_TOKEN_SOURCE, 'i');
const SINGLE_DATE_RE = new RegExp(String.raw`^${DATE_TOKEN_SOURCE}$`, 'i');

const GRADE_RE =
  /(?:\b(?:GPA|CGPA|Grade|Percentage|Score)\s*[:\-]?\s*[0-9]+(?:\.[0-9]+)?(?:\s*\/\s*[0-9]+(?:\.[0-9]+)?)?%?|\b[0-9]\.[0-9]+\s*\/\s*[0-9]\.[0-9]+\b|\b(?:(?:First|Second|Third)[ -]Class(?:\s+Honours)?|Distinction|Merit|(?:Magna|Summa)?\s*Cum Laude)\b)/i;

const DEGREE_RE =
  /(?:\b(?:bachelor|master|doctorate|doctor|associate)(?:['’]s)?(?:\s+of\s+(?:science|arts|engineering|technology|commerce|business(?:\s+administration)?|fine\s+arts|design|law))?|\b(?:b\.?\s?tech\.?|m\.?\s?tech\.?|b\.?\s?sc\.?|m\.?\s?sc\.?|b\.?\s?s\.?|m\.?\s?s\.?|b\.?\s?a\.?|m\.?\s?a\.?|b\.?\s?e\.?|m\.?\s?e\.?|b\.?ca\.?|m\.?ca\.?|bba|mba|ph\.?\s?d\.?|b\.?com\.?|m\.?com\.?|diploma|high\s+school\s+diploma)\b)/i;
const INSTITUTION_RE = /\b(?:university|college|institute|school|academy|polytechnic|conservatory|seminary|iit|nit|iiit)\b/i;
const ROLE_RE =
  /\b(?:engineer|developer|programmer|architect|scientist|analyst|designer|manager|director|lead|intern|associate|assistant|consultant|specialist|coordinator|administrator|officer|executive|founder|co-founder|president|owner|partner|principal|researcher|lecturer|professor|teacher|tutor|writer|editor|strategist|planner|accountant|technician|supervisor|head|chief|representative|agent|recruiter|marketer|producer|artist|illustrator|photographer|therapist|nurse|physician|lawyer|attorney|paralegal|volunteer)\b/i;
const COMPANY_RE =
  /\b(?:inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|technologies|technology|solutions|labs|laboratories|systems|group|consulting|services|studios?|software|analytics|bank|foundation|ventures|capital|media|networks|cloud|digital|platforms|industries|enterprises|holdings|partners|agency)\b\.?/i;
const ISSUER_RE =
  /\b(?:amazon web services|aws|google|microsoft|coursera|udemy|edx|oracle|cisco|comptia|scrum alliance|project management institute|pmi|meta|ibm|linkedin learning|databricks|hashicorp|salesforce|adobe|autodesk|linux foundation|cloud native computing foundation|cncf)\b/i;

const TECH_WORDS_RE =
  /\b(?:react(?: native)?|next\.?js|vue(?:\.js)?|angular|svelte(?:kit)?|typescript|javascript|node\.?js|express(?:\.js)?|python|django|flask|fastapi|java|spring(?:\s+boot)?|kotlin|swift|go(?:lang)?|rust|ruby(?: on rails)?|php|laravel|html5?|css3?|sass|scss|tailwind(?:\s*css)?|bootstrap|mongodb|postgres(?:ql)?|mysql|sqlite|redis|graphql|rest(?:ful)?\s*apis?|docker|kubernetes|terraform|ansible|aws|azure|gcp|google cloud|firebase|supabase|git|github|gitlab|figma|jest|vitest|cypress|playwright|webpack|vite|mapbox|d3(?:\.js)?|pandas|numpy|tensorflow|pytorch|scikit-learn|machine learning|llm|openai|langchain)\b/i;

const DESCRIPTION_START_RE =
  /^(?:led|built|developed|designed|implemented|created|managed|improved|reduced|increased|launched|delivered|automated|collaborated|engineered|architected|mentored|spearheaded|owned|drove|optimized|maintained|supported|analyzed|conducted|coordinated|migrated|deployed|wrote|tested|integrated|streamlined|established|partnered|presented|researched|assisted|helped|handled|generated|produced|monitored|documented|trained|facilitated|organi[sz]ed|planned|reviewed|evaluated|identified|resolved|taught|published|awarded|achieved)\b/i;

const BULLET_RE = /^(?:[•●▪◦‣∙·]|\*(?=\s)|[-–—](?=\s)|\d{1,2}[.)](?=\s))\s*/;
const LINK_LABEL_RE =
  /^(?:github|gitlab|live demo|demo|website|portfolio|link|links|repo|repository|source code|play store|app store|documentation|docs|case study)$/i;

const HEADING_LOOKUP = new Map();
const HEADING_COMPACT_LOOKUP = new Map();
for (const [section, aliases] of [
  [
    'summary',
    [
      'summary',
      'professional summary',
      'career summary',
      'executive summary',
      'profile',
      'professional profile',
      'about',
      'about me',
      'objective',
      'career objective',
      'professional objective',
    ],
  ],
  [
    'education',
    ['education', 'academic background', 'academics', 'education history', 'academic qualifications', 'academic details'],
  ],
  [
    'experience',
    [
      'experience',
      'work experience',
      'professional experience',
      'relevant experience',
      'employment',
      'employment history',
      'work history',
      'career history',
      'internship',
      'internships',
      'internship experience',
      'professional internships',
    ],
  ],
  [
    'skills',
    [
      'skills',
      'technical skills',
      'core skills',
      'key skills',
      'skills and tools',
      'skills tools',
      'technical proficiencies',
      'core competencies',
      'competencies',
      'technologies',
    ],
  ],
  [
    'projects',
    ['projects', 'personal projects', 'academic projects', 'key projects', 'selected projects', 'side projects', 'portfolio'],
  ],
  [
    'certifications',
    [
      'certifications',
      'certificates',
      'licenses and certifications',
      'certifications and licenses',
      'certifications licenses',
      'licenses certifications',
    ],
  ],
  [
    'achievements',
    ['achievements', 'awards', 'honors', 'honours', 'awards and achievements', 'achievements and awards', 'accomplishments'],
  ],
  ['_ignore', ['notes', 'note', 'disclaimer', 'references', 'declaration']],
]) {
  for (const alias of aliases) {
    const normalized = normalizeHeading(alias);
    HEADING_LOOKUP.set(normalized, section);
    // Compact keys also recognise letter-spaced headings such as "E X P E R I E N C E".
    HEADING_COMPACT_LOOKUP.set(normalized.replace(/\s+/g, ''), section);
  }
}

function cleanLine(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalizeHeading(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
}

function isArtifactLine(line) {
  return (
    /^--\s*(?:page\s*)?\d+\s+of\s+\d+\s*--$/i.test(line) ||
    /^page\s+\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(line)
  );
}

function isBulletLine(line) {
  return BULLET_RE.test(line);
}

function stripBullet(line) {
  return cleanLine(String(line).replace(BULLET_RE, ''));
}

function toLines(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/gi, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim());
}

function splitByBlankLines(lines) {
  const blocks = [];
  let current = [];

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line || isArtifactLine(line)) {
      if (current.length > 0) {
        blocks.push(current);
        current = [];
      }
    } else {
      current.push(line);
    }
  }

  if (current.length > 0) blocks.push(current);
  return blocks;
}

function detectHeading(line) {
  if (!line || line.length > 80) return null;

  const colonIndex = line.indexOf(':');
  const prefix = colonIndex >= 0 ? line.slice(0, colonIndex) : line;
  if (prefix.length > 42) return null;

  const normalized = normalizeHeading(prefix);
  const section =
    HEADING_LOOKUP.get(normalized) ?? HEADING_COMPACT_LOOKUP.get(normalized.replace(/\s+/g, ''));
  if (!section) return null;
  if (colonIndex < 0 && line.length > 52) return null;

  const rest = colonIndex >= 0 ? cleanLine(line.slice(colonIndex + 1)) : '';
  if (section === 'experience' && /^\d+\+?\s*(?:years?|yrs?)/i.test(rest)) return null;

  return { section, rest };
}

function splitIntoSections(lines) {
  const sections = { header: [] };
  let current = 'header';

  for (const rawLine of lines) {
    if (isArtifactLine(rawLine)) continue;
    const heading = detectHeading(rawLine);

    if (heading) {
      current = heading.section;
      if (!sections[current]) sections[current] = [];
      if (heading.rest) sections[current].push(heading.rest);
    } else {
      sections[current].push(rawLine);
    }
  }

  return sections;
}

function findEmail(text) {
  const match = String(text).match(new RegExp(EMAIL_SOURCE, 'i'));
  return match ? match[0] : '';
}

function findPhone(lines) {
  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    const withoutNoise = stripUrls(line).replace(new RegExp(EMAIL_SOURCE, 'gi'), ' ');
    const candidates = withoutNoise.match(new RegExp(PHONE_CANDIDATE_SOURCE, 'g')) ?? [];

    for (const candidate of candidates) {
      const phone = candidate.trim().replace(/^[.\-]+|[.,;:]+$/g, '');
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 13) continue;
      if (!/[+().\- ]/.test(phone)) continue;
      if (/(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}/.test(phone)) continue;
      return phone.replace(/\s+/g, ' ');
    }
  }
  return '';
}

function looksLikeCompany(segment) {
  return COMPANY_RE.test(segment);
}

function looksLikeLocation(segment) {
  const value = cleanLine(segment).replace(/^(?:location|based in)\s*:\s*/i, '');
  if (!value || value.length > 80 || /\d/.test(value)) return false;
  if (/^(?:remote|hybrid|on-?site)$/i.test(value)) return true;
  if (looksLikeCompany(value)) return false;

  const parts = value.split(/\s*,\s*/);
  if (parts.length < 2 || parts.length > 3) return false;
  if (!parts.every((part) => /^[A-Za-z][A-Za-z .'-]*$/.test(part))) return false;

  const last = parts[parts.length - 1];
  return /^[A-Z]{2}$/.test(last) || /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*$/.test(last);
}

function extractLocation(lines, email, phone) {
  for (const rawLine of lines.slice(0, 18)) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    const hasEmail = Boolean(email && line.toLowerCase().includes(email.toLowerCase()));
    const hasPhone = Boolean(phone && line.includes(phone));
    const hasUrl = extractUrlsFromText(line).length > 0;
    if (!hasEmail && !hasPhone && !hasUrl) continue;

    let rest = stripUrls(line);
    rest = rest.replace(new RegExp(EMAIL_SOURCE, 'gi'), ' ');
    rest = rest.replace(new RegExp(PHONE_CANDIDATE_SOURCE, 'g'), ' ');
    rest = rest.replace(
      /\b(?:email|e-mail|phone|mobile|tel|telephone|location|address|linkedin|github|portfolio|website)\b\s*:?/gi,
      ' '
    );
    rest = cleanLine(rest);

    const pieces = rest
      .split(/\s*[|•·]\s*/)
      .map((piece) => cleanLine(piece).replace(/^[|,;:\-–—\s]+|[|,;:\-–—\s]+$/g, ''))
      .filter(Boolean);

    for (const piece of pieces) {
      if (looksLikeLocation(piece)) return piece;
    }
  }

  return '';
}

function looksLikeDegree(segment) {
  return DEGREE_RE.test(cleanLine(segment));
}

function looksLikeInstitution(segment) {
  return INSTITUTION_RE.test(cleanLine(segment));
}

function looksLikeRole(segment) {
  return ROLE_RE.test(cleanLine(segment));
}

function pullDateRange(text) {
  const match = String(text).match(DATE_RANGE_RE);
  if (!match) return { startDate: '', endDate: '', rest: String(text) };
  return {
    startDate: cleanLine(match[1]),
    endDate: cleanLine(match[2]),
    rest: String(text).replace(match[0], ' '),
  };
}

function pullSingleDate(text) {
  const match = String(text).match(DATE_ANY_RE);
  if (!match) return { date: '', rest: String(text) };
  return { date: cleanLine(match[0]), rest: String(text).replace(match[0], ' ') };
}

// ---------------------------------------------------------------------------
// Education
// ---------------------------------------------------------------------------

function splitDegreeAndInstitution(segment) {
  const value = cleanLine(segment);

  const atMatch = value.match(/^(.+?)\s+at\s+(.+)$/i);
  if (atMatch && looksLikeDegree(atMatch[1]) && looksLikeInstitution(atMatch[2])) {
    return [cleanLine(atMatch[1]), cleanLine(atMatch[2])];
  }

  const parts = value.split(/\s*,\s*/);
  if (parts.length >= 2) {
    if (looksLikeInstitution(parts[0]) && looksLikeDegree(parts.slice(1).join(', '))) {
      return [cleanLine(parts[0]), cleanLine(parts.slice(1).join(', '))];
    }
    for (let index = 1; index < parts.length; index += 1) {
      if (looksLikeInstitution(parts[index])) {
        const first = parts.slice(0, index).join(', ');
        if (looksLikeDegree(first)) {
          return [cleanLine(first), cleanLine(parts.slice(index).join(', '))];
        }
      }
    }
  }

  return [value];
}

function parseDegreeSegment(segment) {
  const value = cleanLine(segment);

  const inMatch = value.match(/^(.+?)\s+in\s+(.+)$/i);
  if (inMatch && looksLikeDegree(inMatch[1])) {
    return { degree: cleanLine(inMatch[1]), field: cleanLine(inMatch[2]) };
  }

  const parenMatch = value.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch && looksLikeDegree(parenMatch[1]) && !looksLikeInstitution(parenMatch[2])) {
    return { degree: cleanLine(parenMatch[1]), field: cleanLine(parenMatch[2]) };
  }

  const separatorMatch = value.match(/^(.+?)\s*[,–—-]\s*(.+)$/);
  if (separatorMatch && looksLikeDegree(separatorMatch[1]) && !looksLikeInstitution(separatorMatch[2])) {
    return { degree: cleanLine(separatorMatch[1]), field: cleanLine(separatorMatch[2]) };
  }

  const acronymMatch = value.match(
    /^((?:b\.?\s?tech|m\.?\s?tech|b\.?\s?sc|m\.?\s?sc|b\.?\s?s|m\.?\s?s|b\.?\s?a|m\.?\s?a|b\.?\s?e|m\.?\s?e|b\.?ca|m\.?ca|bba|mba|ph\.?\s?d|b\.?com|m\.?com)\.?)\s+(.+)$/i
  );
  if (acronymMatch) {
    return { degree: cleanLine(acronymMatch[1]), field: cleanLine(acronymMatch[2]) };
  }

  return { degree: value, field: '' };
}

function groupEducationLines(lines) {
  const groups = [];
  let current = [];

  const flush = () => {
    if (current.length > 0) {
      groups.push(current);
      current = [];
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = cleanLine(lines[index]);
    if (!line || isArtifactLine(line)) {
      flush();
      continue;
    }

    const currentHasDegree = current.some((item) => looksLikeDegree(item));
    const currentHasDate = current.some((item) => DATE_RANGE_RE.test(item));
    const currentHasInstitution = current.some((item) => looksLikeInstitution(item));
    const nextLine = lines.slice(index + 1).map(cleanLine).find(Boolean) ?? '';

    if (
      current.length > 0 &&
      looksLikeDegree(line) &&
      (currentHasDegree || currentHasDate || current.length >= 3)
    ) {
      flush();
    } else if (
      // "Institution A / degree / dates / Institution B / degree / dates" without blank lines.
      currentHasDegree &&
      currentHasDate &&
      currentHasInstitution &&
      looksLikeInstitution(line) &&
      looksLikeDegree(nextLine)
    ) {
      flush();
    }

    current.push(line);
  }

  flush();
  return groups;
}

function buildEducationEntry(group) {
  const range = pullDateRange(group.join('\n'));
  let rest = range.rest;
  let startDate = range.startDate;
  let endDate = range.endDate;
  let grade = '';

  const gradeMatch = rest.match(GRADE_RE);
  if (gradeMatch) {
    grade = cleanLine(gradeMatch[0]);
    rest = rest.replace(gradeMatch[0], ' ');
  }

  const rawSegments = rest
    .split(/\n|\s*[|•·]\s*|\s+[–—]\s+/)
    .map(cleanLine)
    .filter(Boolean);
  const segments = rawSegments.flatMap(splitDegreeAndInstitution);

  let institution = '';
  let degree = '';
  let field = '';

  for (let rawSegment of segments) {
    let segment = cleanLine(rawSegment).replace(
      /^(?:institution|university|college|school|degree|field of study|field|major)\s*:\s*/i,
      ''
    );
    if (!segment) continue;

    const singleYearMatch = segment.match(
      /^(?:(?:class of|graduated(?: in)?|graduation|expected(?: graduation)?(?: in)?)\s*:?\s*)?((?:19|20)\d{2})$/i
    );
    if (singleYearMatch) {
      if (!endDate) endDate = singleYearMatch[1];
      continue;
    }

    if (SINGLE_DATE_RE.test(segment)) {
      if (!endDate) endDate = segment;
      continue;
    }

    if (!degree && looksLikeDegree(segment)) {
      const parsed = parseDegreeSegment(segment);
      degree = parsed.degree;
      if (!field) field = parsed.field;
      continue;
    }

    if (!institution && looksLikeInstitution(segment)) {
      institution = segment;
      continue;
    }

    if (!field) {
      field = segment;
      continue;
    }

    if (!institution) {
      institution = segment;
    }
  }

  if (!institution && !degree && !field) return null;
  return { institution, degree, field, startDate, endDate, grade };
}

function parseEducation(lines) {
  return groupEducationLines(lines)
    .map(buildEducationEntry)
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Experience (includes internships)
// ---------------------------------------------------------------------------

function looksLikeDescription(line) {
  const value = cleanLine(line);
  const words = value.split(/\s+/).filter(Boolean).length;
  if (words >= 8) return true;
  if (words >= 4 && /[.!?]$/.test(value)) return true;
  return words >= 2 && value.length > 14 && DESCRIPTION_START_RE.test(value);
}

function looksLikeBulletContinuation(line, previousBullet) {
  const value = cleanLine(line);
  if (!value) return false;

  // Wrapped lines usually start with a lowercase word, a number, or punctuation.
  if (/^[a-z0-9%)\]}.,;:!?]/.test(value)) return true;
  if (DATE_RANGE_RE.test(value) || looksLikeRole(value) || looksLikeLocation(value) || looksLikeCompany(value)) {
    return false;
  }
  // A full sentence that does not look like a header is probably a wrapped bullet.
  if (/[.!?]$/.test(value) && value.split(/\s+/).length >= 2) return true;
  // If the previous bullet is unfinished, continue it unless this line looks like a new header.
  return Boolean(previousBullet && !/[.!?]$/.test(previousBullet));
}

function splitExperienceHeaderLine(line) {
  const segments = cleanLine(line)
    .split(/\s*[|•·]\s*|\s+[–—]\s+/)
    .map(cleanLine)
    .filter(Boolean);

  const expanded = [];
  for (const segment of segments) {
    const atMatch = segment.match(/^(.+?)\s+at\s+(.+)$/i);
    if (atMatch && looksLikeRole(atMatch[1]) && !looksLikeRole(atMatch[2])) {
      expanded.push(cleanLine(atMatch[1]), cleanLine(atMatch[2]));
    } else {
      expanded.push(segment);
    }
  }

  return expanded;
}

function buildExperienceEntry({ headerLines, dateLine, bullets }) {
  let startDate = '';
  let endDate = '';
  const segments = [];

  for (const line of [...headerLines, dateLine].filter(Boolean)) {
    let work = cleanLine(line);
    const range = pullDateRange(work);
    if (range.startDate || range.endDate) {
      if (!startDate) startDate = range.startDate;
      if (!endDate) endDate = range.endDate;
      work = cleanLine(range.rest);
    }
    if (work) segments.push(...splitExperienceHeaderLine(work));
  }

  let role = '';
  let company = '';
  let location = '';

  for (const rawSegment of segments) {
    const segment = cleanLine(rawSegment).replace(/^[-–—:]\s*/, '');
    if (!segment) continue;

    const labelMatch = segment.match(
      /^(role|position|title|job title|company|employer|organization|organisation|location)\s*:\s*(.+)$/i
    );
    if (labelMatch) {
      const key = labelMatch[1].toLowerCase();
      const value = cleanLine(labelMatch[2]);
      if (key === 'location') {
        if (!location) location = value;
      } else if (key === 'company' || key === 'employer' || key === 'organization' || key === 'organisation') {
        if (!company) company = value;
      } else if (!role) {
        role = value;
      }
      continue;
    }

    if (!role && looksLikeRole(segment)) {
      role = segment;
      continue;
    }

    if (!location && looksLikeLocation(segment)) {
      location = segment;
      continue;
    }

    if (!company) {
      company = segment;
      continue;
    }

    if (!role) {
      role = segment;
      continue;
    }

    if (!location) {
      location = segment;
      continue;
    }

    company = company ? `${company}, ${segment}` : segment;
  }

  return {
    company,
    role,
    startDate,
    endDate,
    location,
    bullets: bullets.map(cleanLine).filter(Boolean),
  };
}

function parseExperience(lines) {
  const entries = [];
  let current = null;
  let pendingHeader = [];

  const finishCurrent = () => {
    if (!current) return;
    const entry = buildExperienceEntry(current);
    if (entry.role || entry.company || entry.bullets.length > 0 || entry.startDate || entry.endDate) {
      entries.push(entry);
    }
    current = null;
  };

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line || isArtifactLine(line)) continue;

    if (isBulletLine(line)) {
      const text = stripBullet(line);
      if (!text) continue;

      // Lines collected after a bullet block are the header of a new, date-less role.
      if (pendingHeader.length > 0) {
        finishCurrent();
        current = { headerLines: pendingHeader, dateLine: '', bullets: [] };
        pendingHeader = [];
      }

      if (!current) current = { headerLines: [], dateLine: '', bullets: [] };
      current.bullets.push(text);
      continue;
    }

    if (DATE_RANGE_RE.test(line)) {
      finishCurrent();
      current = { headerLines: pendingHeader, dateLine: line, bullets: [] };
      pendingHeader = [];
      continue;
    }

    if (!current) {
      pendingHeader.push(line);
    } else if (pendingHeader.length === 0 && current.bullets.length > 0 && looksLikeBulletContinuation(line, current.bullets[current.bullets.length - 1])) {
      // A wrapped bullet line belongs to the previous bullet, not to a new role.
      const lastIndex = current.bullets.length - 1;
      current.bullets[lastIndex] = cleanLine(`${current.bullets[lastIndex]} ${line}`);
    } else if (pendingHeader.length === 0 && looksLikeDescription(line)) {
      current.bullets.push(line);
    } else if (current.bullets.length === 0) {
      // Company and location lines often come after the role/date line and before the bullets.
      current.headerLines.push(line);
    } else {
      pendingHeader.push(line);
    }
  }

  finishCurrent();

  if (pendingHeader.length > 0) {
    const entry = buildExperienceEntry({ headerLines: pendingHeader, dateLine: '', bullets: [] });
    if (entry.role || entry.company || entry.location) entries.push(entry);
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

function parseSkills(lines) {
  const groups = new Map();

  for (const rawLine of lines) {
    const line = stripBullet(cleanLine(rawLine));
    if (!line || isArtifactLine(line)) continue;

    let category = 'Skills';
    let itemsText = line;

    const colonIndex = line.indexOf(':');
    if (colonIndex > 0 && colonIndex <= 42) {
      category = cleanLine(line.slice(0, colonIndex));
      itemsText = line.slice(colonIndex + 1);
    } else {
      const dashMatch = line.match(/^([A-Za-z][A-Za-z &/+.#-]{1,32})\s+[–—]\s+(.+)$/);
      if (dashMatch) {
        category = cleanLine(dashMatch[1]);
        itemsText = dashMatch[2];
      }
    }

    const items = itemsText
      .split(/\s*[,;|•·]\s*/)
      .map((item) => cleanLine(item).replace(/\.$/, ''))
      .filter(Boolean);

    if (items.length === 0) continue;
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(...items);
  }

  return Object.fromEntries(groups);
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

function looksLikeTechLine(text) {
  const value = cleanLine(text);
  if (!value || value.length > 140) return false;
  if (extractUrlsFromText(value).length > 0) return false;
  if (/^(?:tech(?:nologies|nology)?|stack|tools|built with)\s*:/i.test(value)) return true;
  if (/[,;|·]/.test(value) && !/[.!?]$/.test(value) && value.split(/\s+/).length <= 24) return true;
  return TECH_WORDS_RE.test(value) && value.split(/\s+/).length <= 8 && !/[.!?]$/.test(value);
}

function isLinkLabel(text) {
  return LINK_LABEL_RE.test(cleanLine(text).replace(/[:.]+$/, ''));
}

function linkHintFromText(text) {
  const value = cleanLine(text);
  const lookahead = String.raw`(?=(?:https?:\/\/|www\.|(?:linkedin|github|gitlab|behance|dribbble|medium|leetcode|kaggle|huggingface)\.[a-z]+\/))`;
  const match = value.match(new RegExp(String.raw`^(.{1,40}?)\s*[:|–—-]\s*${lookahead}`, 'i'));
  return match ? cleanLine(match[1]) : '';
}

function splitTechItems(text) {
  return cleanLine(text)
    .replace(/^(?:tech(?:nologies|nology)?|stack|tools|built with)\s*[:\-–—]?\s*/i, '')
    .split(/\s*[,;|•·]\s*|\s+[–—]\s+/)
    .map((item) => cleanLine(item).replace(/^and\s+/i, ''))
    .filter(Boolean);
}

function createEmptyProject() {
  return { title: '', techStack: [], links: [], extra: [], bullets: [] };
}

function addHeaderLinesToProject(project, lines) {
  let pendingLabel = '';

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    const segments = line
      .split(/\s*[|•·]\s*|\s+[–—]\s+/)
      .map(cleanLine)
      .filter(Boolean);

    for (const segment of segments) {
      const urls = extractUrlsFromText(segment);

      if (urls.length > 0) {
        const inlineHint = linkHintFromText(segment);
        const hint = inlineHint || (isLinkLabel(pendingLabel) ? pendingLabel : '');
        for (const url of urls) project.links.push({ label: hint, url });
        pendingLabel = '';
        continue;
      }

      if (isLinkLabel(segment)) {
        pendingLabel = segment;
        continue;
      }

      pendingLabel = '';

      if (!project.title) {
        project.title = segment;
        continue;
      }

      if (/^(?:tech(?:nologies|nology)?|stack|tools|built with)\b/i.test(segment) || looksLikeTechLine(segment)) {
        project.techStack.push(...splitTechItems(segment));
      } else {
        project.extra.push(segment);
      }
    }
  }
}

function isPureTechLine(line) {
  const value = cleanLine(line);
  if (!value) return false;
  if (value.includes('|') || /\s+[–—]\s+/.test(value)) return false;
  return looksLikeTechLine(value) || /^(?:tech(?:nologies|nology)?|stack|tools|built with)\b/i.test(value);
}

function isLinkOnlyLine(line) {
  const parts = cleanLine(line)
    .split(/\s*[|•·,]\s*/)
    .map((part) => cleanLine(part).replace(/[:.]+$/, ''))
    .filter(Boolean);
  return parts.length > 0 && parts.every(isLinkLabel);
}

function isProjectAttachmentLine(line) {
  return extractUrlsFromText(line).length > 0 || isLinkOnlyLine(line) || isPureTechLine(line);
}

/** Move leading URL, link-label, or tech lines from a pending header block onto the current project. */
function attachLeadingProjectDetails(current, headerRun) {
  let attached = false;
  while (headerRun.length > 0 && isProjectAttachmentLine(headerRun[0])) {
    addHeaderLinesToProject(current, [headerRun.shift()]);
    attached = true;
  }
  return attached;
}

function finalizeProject(project) {
  return {
    title: cleanLine(project.title),
    description: cleanLine([...project.extra, ...project.bullets].join(' ')),
    techStack: project.techStack,
    links: project.links,
  };
}

function hasProjectData(project) {
  return Boolean(
    project.title || project.description || project.techStack.length > 0 || project.links.length > 0
  );
}

function parseProjects(lines) {
  const cleaned = lines.map(cleanLine).filter((line) => line && !isArtifactLine(line));
  if (cleaned.length === 0) return [];

  // With no bullets, blank-line blocks are the best available entry boundaries.
  if (!cleaned.some(isBulletLine)) {
    const blocks = splitByBlankLines(lines);
    const groups = blocks.length > 1 ? blocks : [cleaned];
    return groups
      .map((group) => {
        const project = createEmptyProject();
        addHeaderLinesToProject(project, group);
        return finalizeProject(project);
      })
      .filter(hasProjectData);
  }

  const projects = [];
  let current = null;
  let headerRun = [];

  const startProject = (header) => {
    const project = createEmptyProject();
    addHeaderLinesToProject(project, header);
    return project;
  };

  for (const line of cleaned) {
    if (isBulletLine(line)) {
      const text = stripBullet(line);
      if (!text) continue;

      if (headerRun.length > 0) {
        // Link or tech lines directly after a bullet block belong to that project,
        // even when the next project's header follows them before the next bullet.
        if (current) attachLeadingProjectDetails(current, headerRun);

        if (headerRun.length > 0) {
          current = startProject(headerRun);
          projects.push(current);
          headerRun = [];
        }
      }

      if (!current) {
        current = createEmptyProject();
        projects.push(current);
      }

      current.bullets.push(text);
    } else {
      headerRun.push(line);
    }
  }

  if (headerRun.length > 0) {
    if (current) attachLeadingProjectDetails(current, headerRun);
    if (headerRun.length > 0) projects.push(startProject(headerRun));
  }

  return projects.map(finalizeProject).filter(hasProjectData);
}

// ---------------------------------------------------------------------------
// Certifications and achievements
// ---------------------------------------------------------------------------

function buildCertification(blockLines) {
  const joined = blockLines.join(' | ');
  const dateInfo = pullSingleDate(joined);

  const rest = dateInfo.rest
    .replace(/\b(?:issued|earned|completed|obtained)\b\s*:?/gi, ' ')
    .replace(/\(\s*\)/g, ' ');

  const pieces = rest
    .split(/\s*[|•·]\s*/)
    .map((piece) => cleanLine(piece).replace(/^[-–—:\s]+|[-–—:\s]+$/g, ''))
    .filter(Boolean);

  const trimEdges = (value) => cleanLine(value).replace(/^[-–—,:;\s]+|[-–—,:;\s]+$/g, '');

  let title = trimEdges(pieces.shift() ?? '');
  let issuer = trimEdges(pieces.join(', '));

  if (!issuer && dateInfo.date) {
    const commaParts = title
      .split(/\s*,\s*/)
      .map(trimEdges)
      .filter(Boolean);
    if (commaParts.length >= 2 && ISSUER_RE.test(commaParts[commaParts.length - 1])) {
      issuer = commaParts.pop();
      title = commaParts.join(', ');
    }
  }

  if (!title) return null;
  return { title, issuer, date: dateInfo.date };
}

function parseCertifications(lines) {
  const blocks = splitByBlankLines(lines);
  const result = [];

  if (blocks.length > 1) {
    for (const block of blocks) {
      const entry = buildCertification(block);
      if (entry) result.push(entry);
    }
  } else {
    for (const line of lines) {
      const value = cleanLine(line);
      if (!value) continue;
      const entry = buildCertification([value]);
      if (entry) result.push(entry);
    }
  }

  return result;
}

function parseAchievements(lines) {
  const blocks = splitByBlankLines(lines);
  const result = [];

  for (const block of blocks) {
    if (block.some(isBulletLine)) {
      let current = '';
      for (const line of block) {
        if (isBulletLine(line)) {
          if (current) result.push(current);
          current = stripBullet(line);
        } else if (current) {
          current = cleanLine(`${current} ${line}`);
        } else {
          current = line;
        }
      }
      if (current) result.push(current);
    } else if (blocks.length > 1) {
      result.push(block.join(' '));
    } else {
      result.push(...block);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

function extractHeadline(linesAfterName) {
  for (const line of linesAfterName) {
    if (!line || isArtifactLine(line)) continue;
    if (/^(?:resume|curriculum vitae|cv)$/i.test(line)) continue;
    if (extractUrlsFromText(line).length > 0) continue;
    if (new RegExp(EMAIL_SOURCE, 'i').test(line)) continue;
    if (looksLikeLocation(line)) continue;
    if (line.length > 90 || line.split(/\s+/).length > 10 || /[.!?]$/.test(line)) continue;
    return line;
  }
  return '';
}

/** Fit fallback output to the validator's limits so unusual PDFs cannot fail validation. */
function fitToSchema(raw) {
  const fit = (value, max) => cleanText(value).slice(0, max);

  return {
    name: fit(raw.name, 200),
    headline: fit(raw.headline, 240),
    about: fit(raw.about, 10_000),
    contact: {
      email: fit(raw.contact.email, 254),
      phone: fit(raw.contact.phone, 60),
      location: fit(raw.contact.location, 160),
      links: raw.contact.links.slice(0, 15).map((link) => ({
        label: fit(link.label, 120),
        url: fit(link.url, 2000),
      })),
    },
    education: raw.education.slice(0, 30).map((item) => ({
      institution: fit(item.institution, 200),
      degree: fit(item.degree, 200),
      field: fit(item.field, 200),
      startDate: fit(item.startDate, 60),
      endDate: fit(item.endDate, 60),
      grade: fit(item.grade, 80),
    })),
    experience: raw.experience.slice(0, 40).map((item) => ({
      company: fit(item.company, 200),
      role: fit(item.role, 200),
      startDate: fit(item.startDate, 60),
      endDate: fit(item.endDate, 60),
      location: fit(item.location, 160),
      bullets: item.bullets.slice(0, 40).map((bullet) => fit(bullet, 1200)).filter(Boolean),
    })),
    skills: Object.fromEntries(
      Object.entries(raw.skills)
        .slice(0, 60)
        .map(([category, items]) => [
          fit(category, 80) || 'Skills',
          items.slice(0, 80).map((item) => fit(item, 100)).filter(Boolean),
        ])
    ),
    projects: raw.projects.slice(0, 40).map((item) => ({
      title: fit(item.title, 200),
      description: fit(item.description, 4000),
      techStack: item.techStack.slice(0, 50).map((tech) => fit(tech, 100)).filter(Boolean),
      links: item.links.slice(0, 10).map((link) => ({
        label: fit(link.label, 120),
        url: fit(link.url, 2000),
      })),
    })),
    certifications: raw.certifications.slice(0, 50).map((item) => ({
      title: fit(item.title, 240),
      issuer: fit(item.issuer, 200),
      date: fit(item.date, 80),
    })),
    achievements: raw.achievements.slice(0, 60).map((item) => fit(item, 800)).filter(Boolean),
  };
}

/**
 * Parse resume text into the shared schema. Hyperlinks found in the PDF
 * (for example from link annotations) are merged with URLs found by regex.
 */
export function extractResumeFallback(text, hyperlinks = []) {
  const lines = toLines(text);
  const sections = splitIntoSections(lines);

  const headerLines = (sections.header ?? []).map(cleanLine).filter((line) => line && !isArtifactLine(line));
  const name = headerLines[0] ?? '';
  const headline = extractHeadline(headerLines.slice(1));

  const email = findEmail(text);
  const phone = findPhone(lines);
  const location = extractLocation(lines, email, phone);

  const normalizedProvidedLinks = (Array.isArray(hyperlinks) ? hyperlinks : [])
    .map((link) => ({
      label: link?.label ?? link?.text ?? '',
      url: normalizeHttpUrl(link?.url),
    }))
    .filter((link) => Boolean(link.url));

  // Prefer profile links that appear in the resume header so project URLs stay on project cards.
  const headerUrls = extractUrlsFromText((sections.header ?? []).join('\n'));
  const headerKeys = new Set(headerUrls.map((url) => httpUrlKey(url)));
  const headerAnnotationLinks = normalizedProvidedLinks.filter((link) => headerKeys.has(httpUrlKey(link.url)));
  let contactLinks = [
    ...headerAnnotationLinks,
    ...headerUrls.map((url) => ({ label: '', url })),
  ];

  if (contactLinks.length === 0) {
    contactLinks = [
      ...normalizedProvidedLinks,
      ...extractUrlsFromText(text).map((url) => ({ label: '', url })),
    ];
  }

  const raw = {
    name,
    headline,
    about: cleanLine((sections.summary ?? []).join(' ')),
    contact: {
      email,
      phone,
      location,
      links: contactLinks,
    },
    education: parseEducation(sections.education ?? []),
    experience: parseExperience(sections.experience ?? []),
    skills: parseSkills(sections.skills ?? []),
    projects: parseProjects(sections.projects ?? []),
    certifications: parseCertifications(sections.certifications ?? []),
    achievements: parseAchievements(sections.achievements ?? []),
  };

  return validateAndCleanResume(fitToSchema(raw));
}

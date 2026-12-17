import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

/**
 * Generates samples/sample-resume.pdf — a two-page synthetic resume with real PDF link annotations.
 * Every person, company, school, metric, and link is fictional.
 *
 * Run from the project root: npm run generate:sample
 * This is a development utility, not part of the request pipeline.
 */

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.resolve(scriptDir, '../../samples/sample-resume.pdf');
fs.mkdirSync(path.dirname(outputPath), { recursive: true });

const colors = {
  ink: '#14231e',
  body: '#34423c',
  muted: '#66726c',
  accent: '#1f6f5c',
  line: '#d9ddd8',
};

const doc = new PDFDocument({
  size: 'A4',
  margins: { top: 50, bottom: 50, left: 54, right: 54 },
  bufferPages: true,
  info: {
    Title: 'Aarav Mehta - Synthetic Resume',
    Author: 'Resume to Portfolio sample generator',
    Subject: 'Synthetic resume for demonstration. All details are fictional.',
    Keywords: 'synthetic, sample, resume, portfolio',
    Creator: 'Resume to Portfolio',
  },
});

const chunks = [];
doc.on('data', (chunk) => chunks.push(chunk));
doc.on('end', () => {
  fs.writeFileSync(outputPath, Buffer.concat(chunks));
  console.log(`[sample] Wrote ${outputPath}`);
});

const left = 54;
const right = doc.page.width - 54;
const contentWidth = right - left;
const bottomLimit = doc.page.height - 56;
let y = 50;

function addPage() {
  doc.addPage();
  y = 50;
}

function ensureSpace(height) {
  if (y + height > bottomLimit) addPage();
}

function sectionTitle(title) {
  ensureSpace(46);
  y += 6;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(colors.accent);
  doc.text(title.toUpperCase(), left, y, { lineBreak: false });
  y += 12.5;
  doc.moveTo(left, y).lineTo(right, y).strokeColor(colors.line).lineWidth(0.6).stroke();
  y += 9;
}

function drawInline(parts, rowY, size = 9.3) {
  let x = left;

  for (const part of parts) {
    doc
      .font(part.bold ? 'Helvetica-Bold' : part.italic ? 'Helvetica-Oblique' : 'Helvetica')
      .fontSize(size)
      .fillColor(part.color ?? colors.body);

    const options = { lineBreak: false };
    if (part.link) {
      options.link = part.link;
      options.underline = true;
      doc.fillColor(colors.accent);
    }

    doc.text(part.text, x, rowY, options);
    x += doc.widthOfString(part.text);
  }

  if (x > right + 0.5) {
    throw new Error(`Inline row is too wide for the page: ${(x - left).toFixed(1)}pt > ${contentWidth}pt`);
  }

  return rowY + size * 1.6;
}

function paragraph(value) {
  doc.font('Helvetica').fontSize(9.8).fillColor(colors.body);
  const height = doc.heightOfString(value, { width: contentWidth, lineGap: 1.8 });
  ensureSpace(height + 6);
  doc.text(value, left, y, { width: contentWidth, lineGap: 1.8 });
  y = doc.y + 6;
}

function bullet(value) {
  doc.font('Helvetica').fontSize(9.6).fillColor(colors.body);
  const textWidth = contentWidth - 14;
  const height = doc.heightOfString(value, { width: textWidth, lineGap: 1.5 });
  ensureSpace(height + 7);

  doc.text('\u2022', left + 1, y, { lineBreak: false });
  doc.text(value, left + 14, y, { width: textWidth, lineGap: 1.5 });
  y = doc.y + 2.5;
}

function rightLabel(value, rowY, size = 8.8) {
  doc.font('Helvetica-Bold').fontSize(size).fillColor(colors.muted);
  const width = doc.widthOfString(value);
  doc.text(value, right - width, rowY, { lineBreak: false });
}

function experienceEntry({ role, company, dates, location, bullets }) {
  ensureSpace(58);

  doc.font('Helvetica-Bold').fontSize(11).fillColor(colors.ink);
  doc.text(role, left, y, { lineBreak: false });
  rightLabel(`${dates}  \u00b7  ${location}`, y + 2.5);

  y += 15;
  doc.font('Helvetica-Bold').fontSize(9.8).fillColor(colors.accent);
  doc.text(company, left, y, { lineBreak: false });
  y += 13;

  for (const item of bullets) bullet(item);
  y += 7;
}

function educationEntry({ degree, institution, dates, grade }) {
  ensureSpace(46);

  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(colors.ink);
  doc.text(degree, left, y, { lineBreak: false });
  rightLabel(dates, y + 1.5);

  y += 15;
  y = drawInline(
    [
      { text: institution, bold: true, color: colors.accent },
      { text: '  \u00b7  ', color: colors.muted },
      { text: grade, color: colors.muted },
    ],
    y,
    9.3
  );
  y += 14;
}

function projectEntry({ title, tech, bullets, links }) {
  ensureSpace(116);

  doc.font('Helvetica-Bold').fontSize(10.4).fillColor(colors.ink);
  doc.text(title, left, y, { lineBreak: false });
  y += 14;

  doc.font('Helvetica-Oblique').fontSize(9.1).fillColor(colors.muted);
  const techLine = `Tech: ${tech}`;
  const techHeight = doc.heightOfString(techLine, { width: contentWidth });
  doc.text(techLine, left, y, { width: contentWidth });
  y = doc.y + 4;

  for (const item of bullets) bullet(item);

  // Each link shows its URL as selectable text, and the URL is also a real PDF link annotation.
  for (const link of links) {
    ensureSpace(18);
    y = drawInline(
      [
        { text: `${link.label}: `, bold: true, color: colors.muted },
        { text: link.display, link: link.url },
      ],
      y + 1,
      8.8
    );
    y += 1;
  }

  if (links.length > 0) y += 3;

  y += 8;
}

function skillRow(category, items) {
  ensureSpace(20);
  y = drawInline(
    [
      { text: `${category}: `, bold: true, color: colors.ink },
      { text: items, color: colors.body },
    ],
    y,
    9.6
  );
  y += 3.5;
}

function certificationRow(title, issuer, date) {
  ensureSpace(22);
  y = drawInline(
    [
      { text: title, bold: true, color: colors.ink },
      { text: '  |  ', color: colors.muted },
      { text: issuer, color: colors.body },
      { text: '  |  ', color: colors.muted },
      { text: date, color: colors.muted },
    ],
    y,
    9.2
  );
  y += 6;
}

// ---------------------------------------------------------------------------
// Page 1: header, summary, experience, education
// ---------------------------------------------------------------------------
doc.font('Helvetica-Bold').fontSize(27).fillColor(colors.ink);
doc.text('Aarav Mehta', left, y, { lineBreak: false });
y += 31;

doc.font('Helvetica').fontSize(12.5).fillColor(colors.muted);
doc.text('Senior Software Engineer', left, y, { lineBreak: false });
y += 21;

y = drawInline(
  [
    { text: 'San Francisco, CA', color: colors.muted },
    { text: '  \u00b7  ', color: colors.muted },
    { text: '+1 (415) 555-0137', color: colors.muted },
    { text: '  \u00b7  ', color: colors.muted },
    { text: 'aarav.mehta@example.com', link: 'mailto:aarav.mehta@example.com' },
  ],
  y,
  9.3
) + 2;

y = drawInline(
  [
    { text: 'linkedin.com/in/aarav-mehta-demo', link: 'https://www.linkedin.com/in/aarav-mehta-demo' },
    { text: '  \u00b7  ', color: colors.muted },
    { text: 'github.com/aarav-mehta-demo', link: 'https://github.com/aarav-mehta-demo' },
  ],
  y,
  9.3
) + 17;

sectionTitle('Summary');
paragraph(
  'Software engineer with 7 years of experience designing and shipping cloud-native web applications. Skilled at turning product requirements into reliable, well-tested systems and at mentoring engineers across teams.'
);

sectionTitle('Experience');
experienceEntry({
  role: 'Senior Software Engineer',
  company: 'Northstar Labs',
  dates: 'Jan 2021 \u2013 Present',
  location: 'San Francisco, CA',
  bullets: [
    'Led the rebuild of a customer analytics dashboard used by 40+ enterprise teams, cutting page load time by 45%.',
    'Designed event-driven services on AWS with Node.js and PostgreSQL, processing more than 2 million jobs per day.',
    'Mentored four engineers and introduced code review guidelines that reduced production defects by 30%.',
  ],
});
experienceEntry({
  role: 'Software Engineer',
  company: 'Brightline Systems',
  dates: 'Jun 2018 \u2013 Dec 2020',
  location: 'Seattle, WA',
  bullets: [
    'Built REST APIs and React interfaces for a logistics planning platform serving 120k monthly users.',
    'Automated release pipelines with Docker and GitHub Actions, shrinking deployment time from 40 to 8 minutes.',
  ],
});
experienceEntry({
  role: 'Software Engineering Intern',
  company: 'Cedar Analytics',
  dates: 'May 2017 \u2013 Aug 2017',
  location: 'Austin, TX',
  bullets: [
    'Implemented reusable chart components in React and wrote unit tests that raised coverage from 62% to 84%.',
  ],
});

sectionTitle('Education');
educationEntry({
  degree: 'B.S. in Computer Science',
  institution: 'Riverton University',
  dates: '2014 \u2013 2018',
  grade: 'GPA: 3.9/4.0',
});

// ---------------------------------------------------------------------------
// Page 2: projects, skills, certifications, achievements, notes
// ---------------------------------------------------------------------------
addPage();

sectionTitle('Projects');
projectEntry({
  title: 'Resume Portfolio Generator',
  tech: 'React, Vite, Node.js, Express',
  bullets: [
    'Open-source tool that parses PDF resumes into structured JSON and renders responsive static portfolios.',
    'Added a deterministic heuristic parser so the app works without an LLM API key.',
  ],
  links: [
    {
      label: 'GitHub',
      url: 'https://github.com/aarav-mehta-demo/resume-portfolio-generator',
      display: 'github.com/aarav-mehta-demo/resume-portfolio-generator',
    },
    { label: 'Live Demo', url: 'https://example.com/portfolio-demo', display: 'https://example.com/portfolio-demo' },
  ],
});
projectEntry({
  title: 'Transit Pulse',
  tech: 'TypeScript, Next.js, PostgreSQL, Mapbox',
  bullets: [
    'Real-time transit dashboard that combines public bus and rail feeds into a single map and arrival view.',
    'Cached feed snapshots to keep median API response time under 150 ms during peak hours.',
  ],
  links: [
    {
      label: 'GitHub',
      url: 'https://github.com/aarav-mehta-demo/transit-pulse',
      display: 'github.com/aarav-mehta-demo/transit-pulse',
    },
  ],
});
projectEntry({
  title: 'Study Circle',
  tech: 'React Native, Firebase',
  bullets: [
    'Mobile app that helps small study groups schedule sessions and share notes.',
    'Published to the App Store and reached 1,200 active users in the first six months.',
  ],
  links: [
    {
      label: 'GitHub',
      url: 'https://github.com/aarav-mehta-demo/study-circle',
      display: 'github.com/aarav-mehta-demo/study-circle',
    },
  ],
});

sectionTitle('Skills');
skillRow('Languages', 'JavaScript, TypeScript, Python, SQL');
skillRow('Frontend', 'React, Next.js, HTML, CSS, Tailwind CSS');
skillRow('Backend', 'Node.js, Express, REST APIs, PostgreSQL');
skillRow('Cloud & DevOps', 'AWS, Docker, GitHub Actions, Terraform, Linux');

sectionTitle('Certifications');
certificationRow('AWS Certified Solutions Architect \u2013 Associate', 'Amazon Web Services', 'Mar 2023');
certificationRow('Google Cloud Professional Cloud Architect', 'Google Cloud', 'Sep 2021');

sectionTitle('Achievements');
bullet('Winner, Riverton University Annual Hackathon (2018)');
bullet('Speaker, Bay Area JavaScript Meetup on practical event-driven design (2022)');
bullet('Open-source contributor with 300+ merged pull requests across developer tooling projects');

sectionTitle('Notes');
paragraph('Synthetic resume for demonstration. All names, companies, schools, and details are fictional.');

doc.end();

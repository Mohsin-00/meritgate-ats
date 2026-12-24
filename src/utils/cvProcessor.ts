import { computeSkillMatch, mentionsSkill } from './atsLogic.ts';

export interface ParsedCvResult {
  extractedPii: {
    fullName: string;
    email: string;
    phone: string;
    university: string;
    graduationYear: string;
  };
  extractedProfile: {
    educationSummary: string;
    yearsExperience: number;
    skills: string[];
    workSummary: string;
  };
  redactedCvText: string;
  redactionCounts: {
    names: number;
    emails: number;
    phones: number;
    institutions: number;
    years: number;
    links: number;
  };
  skillMatch: {
    score: number;
    matched: string[];
    missing: string[];
  };
}

const KNOWN_COMPETENCIES = [
  'TypeScript',
  'JavaScript',
  'HTML5',
  'HTML',
  'CSS3',
  'CSS',
  'Tailwind CSS',
  'Python',
  'Java',
  'C++',
  'C#',
  'Go',
  'React',
  'Next.js',
  'Angular',
  'Vue',
  'Redux',
  'Node.js',
  'Express',
  'Playwright',
  'Cypress',
  'Selenium',
  'Jest',
  'API Testing',
  'CI/CD Pipelines',
  'CI/CD',
  'GitHub Actions',
  'Bug Triage',
  'QA Automation',
  'Regression Testing',
  'Accessibility',
  'WCAG',
  'SQL',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'Redis',
  'Query Optimization',
  'Database Indexing',
  'Backup & Recovery',
  'Schema Design',
  'Data Modeling',
  'ETL',
  'Docker',
  'Kubernetes',
  'Terraform',
  'Ansible',
  'Linux',
  'Nginx',
  'Prometheus',
  'Grafana',
  'AWS',
  'Firebase',
  'REST APIs',
  'REST API',
  'GraphQL',
  'Microservices',
  'Git',
  'Figma',
  'SEO',
  'Power BI',
  'Excel',
  'Agile',
  'Scrum',
  'Jira',
];

const HEADER_IGNORE = /^(resume|curriculum vitae|cv|profile|summary|objective|experience|work experience|education|skills|projects|certifications|contact|personal details|references)$/i;

const UNIVERSITY_KEYWORDS =
  /\b(university|institute|college|school of|polytechnic|nust|fast-nuces|fast nuces|lums|comsats|pucit|uet|giki|uol|itu|iba|ned|ku|stanford|mit|oxford|cambridge)\b/i;

/** Short degree codes must be upper case, otherwise ordinary words like "be" would count. */
const DEGREE_CODES = /(?<![A-Za-z])(BS|B\.S\.|BSc|B\.Sc|BA|B\.A\.|BBA|BE|B\.E\.|MS|M\.S\.|MSc|M\.Sc|MBA|MA|PhD|Ph\.D\.)(?![A-Za-z])/;
const DEGREE_WORDS = /\b(bachelor|master|associate degree|diploma|doctorate)/i;
const mentionsDegree = (line: string): boolean => DEGREE_CODES.test(line) || DEGREE_WORDS.test(line);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "Example University (2022)" must become "Example University", or it will not match the CV text. */
const withoutYears = (name: string): string =>
  name
    .replace(/\b(19|20)\d{2}\b/g, '')
    .replace(/\([\s\-–—]*\)/g, '')
    .replace(/[\s(,\-–—]+$/, '')
    .trim();

function extractEmail(text: string): string {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].trim() : '';
}

function extractPhone(text: string): string {
  const labeled = text.match(/(?:phone|mobile|tel|contact|cell)\s*[:\-]\s*([+\d][\d\s\-().]{6,20}\d)/i);
  if (labeled) return labeled[1].trim();
  const match = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)\d{3,4}[\s.-]?\d{3,4}/);
  if (match && match[0].replace(/\D/g, '').length >= 7) {
    return match[0].trim();
  }
  return '';
}

function extractName(lines: string[]): string {
  for (const line of lines.slice(0, 8)) {
    const labeled = line.match(/^(?:full\s*name|name|candidate)\s*[:\-]\s*(.+)$/i);
    if (labeled) {
      const candidate = labeled[1].split(/[|•·]/)[0].trim();
      if (candidate.length >= 2 && candidate.length <= 60) return candidate;
    }
  }

  for (const line of lines.slice(0, 6)) {
    const cleaned = line.replace(/[|•·].*$/, '').trim();
    if (!cleaned || HEADER_IGNORE.test(cleaned)) continue;
    if (/@|http|www\.|\d{4,}/.test(cleaned)) continue;
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z.'-]+$/.test(w))) {
      return cleaned;
    }
  }
  return '';
}

const SECTION_BOUNDARY =
  /^(?:work\s*experience|experience|projects|technical\s*skills|skills|certifications|professional\s*summary|summary|objective|awards|honors|languages|publications|references|extracurriculars)\b/i;

function extractUniversityAndGradYear(lines: string[]): {
  university: string;
  graduationYear: string;
  educationSummary: string;
  educationYearRanges: string[];
} {
  let university = '';
  let graduationYear = '';
  let educationSummary = '';
  const candidateYears: number[] = [];
  const educationYearRanges: string[] = [];

  const eduStartIdx = lines.findIndex((l) =>
    /^education\b/i.test(l.replace(/[:\-]/g, '').trim()),
  );

  let eduWindow: string[];
  if (eduStartIdx >= 0) {
    eduWindow = [lines[eduStartIdx]];
    for (let i = eduStartIdx + 1; i < Math.min(lines.length, eduStartIdx + 12); i++) {
      const normalized = lines[i].replace(/[:\-]/g, '').trim();
      if (SECTION_BOUNDARY.test(normalized)) break;
      eduWindow.push(lines[i]);
    }
  } else {
    eduWindow = lines;
  }

  for (const line of eduWindow) {
    if (!university && UNIVERSITY_KEYWORDS.test(line)) {
      const labeled = line.match(/^(?:university|institution|college)\s*[:\-]\s*(.+)$/i);
      const rawUni = labeled ? labeled[1] : line;
      const parts = rawUni.split(/[|•·,]|\s+[–—-]\s+/).map((p) => p.trim());
      const uniPart = parts.find((p) => UNIVERSITY_KEYWORDS.test(p)) || parts[0];
      if (uniPart && uniPart.length >= 2) {
        university = withoutYears(uniPart);
      }
    }

    if (!educationSummary && mentionsDegree(line)) {
      let deg = line
        .replace(/^(?:degree|education|qualification)\s*[:\-]\s*/i, '')
        .replace(/\b(19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}\b/g, '')
        .replace(/\b(19|20)\d{2}\b/g, '')
        .replace(/\(\s*expected\s*\)/gi, '')
        .replace(/[|•·]\s*$/, '')
        .trim();
      if (university) {
        deg = deg.replace(new RegExp(escapeRegExp(university), 'gi'), '').trim();
      }
      deg = deg.replace(/^[,–—\-\s]+|[,–—\-\s]+$/g, '').trim();
      if (deg.length >= 3) {
        educationSummary = deg;
      }
    }

    const rangeMatches = [
      ...line.matchAll(
        /\b((?:19|20)\d{2})\s*(?:[-–—]|to)\s*((?:19|20)\d{2})(?:\s*\(?\s*expected\s*\)?)?/gi,
      ),
    ];
    const hasEduContext =
      eduStartIdx >= 0 ||
      UNIVERSITY_KEYWORDS.test(line) ||
      mentionsDegree(line) ||
      /grad|expected|class of|pursuing/i.test(line);

    if (hasEduContext) {
      if (rangeMatches.length > 0) {
        for (const rm of rangeMatches) {
          educationYearRanges.push(rm[0]);
          const endYr = Number(rm[2]);
          if (!Number.isNaN(endYr)) candidateYears.push(endYr);
        }
      } else {
        const years = line.match(/\b(19|20)\d{2}\b/g);
        if (years && years.length > 0) {
          const lastYr = Number(years[years.length - 1]);
          if (!Number.isNaN(lastYr)) candidateYears.push(lastYr);
        }
      }
    }
  }

  if (candidateYears.length > 0) {
    graduationYear = String(Math.max(...candidateYears));
  }

  if (!university) {
    for (const line of lines) {
      if (UNIVERSITY_KEYWORDS.test(line)) {
        const parts = line.split(/[|•·,]|\s+[–—-]\s+/).map((p) => p.trim());
        university = withoutYears(parts.find((p) => UNIVERSITY_KEYWORDS.test(p)) || parts[0]);
        break;
      }
    }
  }

  if (!graduationYear) {
    const gradMatch = lines
      .join('\n')
      .match(
        /(?:class of|graduated|expected\s*graduation|graduation(?:\s*year)?|expected)\s*[:\-]?\s*(?:(?:19|20)\d{2}\s*(?:[-–—]|to)\s*)?((?:19|20)\d{2})/i,
      );
    if (gradMatch) graduationYear = gradMatch[1];
  }

  if (!educationSummary) {
    for (const line of lines) {
      if (mentionsDegree(line)) {
        educationSummary = line
          .replace(/\b(19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}\b/g, '')
          .replace(/\b(19|20)\d{2}\b/g, '')
          .replace(/\(\s*expected\s*\)/gi, '')
          .replace(university ? new RegExp(escapeRegExp(university), 'gi') : /$^/, '')
          .replace(/[,–—|\s]+$/g, '')
          .trim();
        break;
      }
    }
  }

  return { university, graduationYear, educationSummary, educationYearRanges };
}

function extractYearsExperience(text: string): number {
  const explicit = text.match(/(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)?/i);
  if (explicit) {
    const val = Math.round(Number(explicit[1]));
    if (!Number.isNaN(val) && val >= 0 && val <= 50) return val;
  }

  const lines = text.split(/\r?\n/);
  const expIdx = lines.findIndex((l) => /^(work\s*)?experience\b/i.test(l.replace(/[:\-]/g, '').trim()));
  const eduIdx = lines.findIndex((l) => /^education\b/i.test(l.replace(/[:\-]/g, '').trim()));
  const expSlice =
    expIdx >= 0
      ? lines.slice(expIdx, eduIdx > expIdx ? eduIdx : expIdx + 20).join('\n')
      : '';

  if (expSlice) {
    const currentYear = new Date().getFullYear();
    const ranges = [...expSlice.matchAll(/\b((?:19|20)\d{2})\s*(?:[-–—to]+)\s*((?:19|20)\d{2}|present|current|now)\b/gi)];
    if (ranges.length > 0) {
      let totalYears = 0;
      for (const m of ranges) {
        const start = Number(m[1]);
        const end = /present|current|now/i.test(m[2]) ? currentYear : Number(m[2]);
        if (end >= start && end - start <= 40) {
          totalYears += Math.max(1, end - start);
        }
      }
      return Math.min(40, totalYears);
    }
  }

  return 0;
}

function extractSkills(text: string, jobRequiredSkills: string[]): string[] {
  const found = new Map<string, string>();

  const dictionary = [...jobRequiredSkills, ...KNOWN_COMPETENCIES];
  for (const skill of dictionary) {
    const trimmed = skill.trim();
    if (!trimmed) continue;
    const norm = trimmed.toLowerCase();
    // "Canva / Figma" lists alternatives; "CI/CD" is a single skill.
    const matched = trimmed.split(/\s+\/\s+/).some((variant) => mentionsSkill(text, variant));

    if (matched && !found.has(norm)) {
      found.set(norm, trimmed);
    }
  }

  const skillsLineMatch = text.match(/(?:technical\s*)?skills\s*[:\-]\s*([^\n]+)/i);
  if (skillsLineMatch) {
    const tokens = skillsLineMatch[1]
      .split(/[,|•·]/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && t.length <= 36);
    for (const token of tokens) {
      const key = token.toLowerCase();
      if (!found.has(key)) {
        found.set(key, token);
      }
    }
  }

  return Array.from(found.values()).slice(0, 15);
}

function extractWorkSummary(redactedText: string): string {
  const redactedLines = redactedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const expIdx = redactedLines.findIndex((l) =>
    /^(work\s*experience|experience|projects|professional\s*summary|summary)\b/i.test(
      l.replace(/[:\-]/g, '').trim(),
    ),
  );

  const bodyLines =
    expIdx >= 0
      ? redactedLines.slice(expIdx + 1, expIdx + 8)
      : redactedLines.filter(
          (l) =>
            !l.includes('[REDACTED NAME]') &&
            !l.includes('[REDACTED EMAIL]') &&
            !l.includes('[REDACTED PHONE]') &&
            !HEADER_IGNORE.test(l),
        );

  const joined = bodyLines.join(' ').replace(/\s+/g, ' ').trim();
  if (joined.length >= 20) {
    return joined.slice(0, 480);
  }
  const fallback = redactedLines
    .filter((l) => l.length > 15)
    .slice(0, 4)
    .join(' ');
  return fallback.slice(0, 480);
}

export function parseAndRedactCv(
  rawText: string,
  jobRequiredSkills: string[] = [],
): ParsedCvResult {
  const cleanText = rawText.replace(/\r\n/g, '\n').trim();
  const lines = cleanText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const email = extractEmail(cleanText);
  const phone = extractPhone(cleanText);
  const fullName = extractName(lines);
  const { university, graduationYear, educationSummary, educationYearRanges } =
    extractUniversityAndGradYear(lines);
  const yearsExperience = extractYearsExperience(cleanText);
  const skills = extractSkills(cleanText, jobRequiredSkills);

  let redacted = cleanText;
  const counts = {
    names: 0,
    emails: 0,
    phones: 0,
    institutions: 0,
    years: 0,
    links: 0,
  };

  redacted = redacted.replace(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g, () => {
    counts.emails += 1;
    return '[REDACTED EMAIL]';
  });
  const redactPhone = (): string => {
    counts.phones += 1;
    return '[REDACTED PHONE]';
  };
  if (phone) redacted = redacted.replaceAll(phone, redactPhone);
  redacted = redacted.replace(/(?<![\w.])\+?\d[\d\s().-]{8,}\d(?!\w)/g, (match) =>
    match.replace(/\D/g, '').length >= 10 ? redactPhone() : match,
  );

  // Redact URLs / LinkedIn / GitHub profiles
  redacted = redacted.replace(/https?:\/\/[^\s)]+|(?:www\.)?linkedin\.com\/[^\s)]+|(?:www\.)?github\.com\/[^\s)]+/gi, () => {
    counts.links += 1;
    return '[REDACTED LINK]';
  });

  if (fullName) {
    const fullRe = new RegExp(`\\b${escapeRegExp(fullName)}\\b`, 'gi');
    const fullMatches = redacted.match(fullRe);
    if (fullMatches) counts.names += fullMatches.length;
    redacted = redacted.replace(fullRe, '[REDACTED NAME]');

    for (const part of fullName.split(/\s+/)) {
      if (part.length >= 3) {
        const partRe = new RegExp(`\\b${escapeRegExp(part)}\\b`, 'g');
        const partMatches = redacted.match(partRe);
        if (partMatches) counts.names += partMatches.length;
        redacted = redacted.replace(partRe, '[REDACTED NAME]');
      }
    }
  }

  if (university) {
    const uniRe = new RegExp(escapeRegExp(university), 'gi');
    const matches = redacted.match(uniRe);
    if (matches) counts.institutions += matches.length;
    redacted = redacted.replace(uniRe, '[REDACTED INSTITUTION]');
  }

  // Scrub personal demographic attributes if present (DOB, Gender, CNIC, Address)
  redacted = redacted.replace(
    /^(?:date of birth|dob|gender|marital status|cnic|nationality|address)\s*[:\-].*$/gim,
    (line) => {
      const label = line.split(/[:\-]/)[0].trim();
      return `${label}: [REDACTED PERSONAL DATA]`;
    },
  );

  // Scrub education year ranges (e.g. 2023-2027 (expected)) and explicit graduation year
  for (const yrRange of educationYearRanges) {
    const rangeRe = new RegExp(escapeRegExp(yrRange), 'g');
    const rangeMatches = redacted.match(rangeRe);
    if (rangeMatches) counts.years += rangeMatches.length;
    redacted = redacted.replace(rangeRe, '[REDACTED YEAR]');
  }

  if (graduationYear) {
    const gradRe = new RegExp(`\\b${escapeRegExp(graduationYear)}\\b`, 'g');
    const matches = redacted.match(gradRe);
    if (matches) counts.years += matches.length;
    redacted = redacted.replace(gradRe, '[REDACTED YEAR]');
  }

  const workSummary = extractWorkSummary(redacted);
  const skillMatch = computeSkillMatch(jobRequiredSkills, skills);

  return {
    extractedPii: {
      fullName,
      email,
      phone,
      university,
      graduationYear,
    },
    extractedProfile: {
      educationSummary: educationSummary || 'Degree Track Extracted from CV',
      yearsExperience,
      skills,
      workSummary,
    },
    redactedCvText: redacted,
    redactionCounts: counts,
    skillMatch,
  };
}

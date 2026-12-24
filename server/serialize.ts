import type {
  ApplicantIdentity,
  CandidateApplication,
  InterviewScorecard,
  JobRequisition,
  PublicJob,
  StaffApplication,
} from '../src/types/ats.ts';
import type { Row } from './db.ts';

export function jobFrom(row: Row): JobRequisition {
  return {
    id: row.id,
    title: row.title,
    department: row.department,
    location: row.location,
    employmentType: row.employment_type,
    compensationRange: row.compensation,
    status: row.status,
    openings: row.openings,
    minYears: row.min_years,
    closesAt: row.closes_at,
    duties: JSON.parse(row.duties),
    requiredSkills: JSON.parse(row.skills),
    educationRequirement: row.education,
    interviewQuestions: JSON.parse(row.questions),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** A role closes at the end of its closing date (UTC). */
export const isAccepting = (row: Row): boolean =>
  row.status === 'open' &&
  (!row.closes_at || row.closes_at >= new Date().toISOString().slice(0, 10));

export function publicJobFrom(row: Row): PublicJob {
  const { interviewQuestions, status: _status, updatedAt: _updatedAt, ...job } = jobFrom(row);
  return {
    ...job,
    competencies: [...new Set(interviewQuestions.map((q) => q.category))],
    acceptingApplications: isAccepting(row),
  };
}

/** Joined columns expected on application rows. */
export const APPLICATION_SELECT = `
  SELECT a.*, j.title AS job_title, j.department AS job_department, j.min_years,
         (SELECT COUNT(*) FROM scorecards s WHERE s.application_id = a.id) AS scorecard_count,
         (SELECT AVG(average) FROM scorecards s WHERE s.application_id = a.id) AS scorecard_avg
    FROM applications a JOIN jobs j ON j.id = a.job_id`;

/** Safe for every role: contains no identity and no internal evaluation. */
export function applicationFrom(row: Row): CandidateApplication {
  return {
    id: row.id,
    jobId: row.job_id,
    jobTitle: row.job_title,
    department: row.job_department,
    blindCode: row.blind_code,
    yearsExperience: row.years,
    skills: JSON.parse(row.skills),
    educationSummary: row.education,
    workSummary: row.work_summary,
    screeningAnswers: JSON.parse(row.answers),
    skillMatchScore: row.match_score,
    stage: row.stage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stageChangedAt: row.stage_changed_at,
  };
}

export function staffApplicationFrom(row: Row, scoresSealed = false): StaffApplication {
  return {
    ...applicationFrom(row),
    source: row.source,
    starred: Boolean(row.starred),
    tags: JSON.parse(row.tags),
    hasAccount: row.applicant_id !== null,
    belowMinYears: row.years < row.min_years,
    scorecardCount: row.scorecard_count,
    averageScore:
      scoresSealed || row.scorecard_avg === null ? null : Math.round(row.scorecard_avg * 100) / 100,
    finalDecisionNote: row.decision_note,
    decidedBy: row.decided_by,
  };
}

export function scorecardFrom(row: Row, jobId: string): InterviewScorecard {
  return {
    id: row.id,
    applicationId: row.application_id,
    jobId,
    panelistUid: row.panelist_id,
    panelistName: row.panelist_name,
    panelistRole: row.panelist_role,
    ratings: JSON.parse(row.ratings),
    averageScore: row.average,
    recommendation: row.recommendation,
    submittedAt: row.submitted_at,
  };
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches a literal value that is not part of a longer word. */
const wholeWord = (value: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, 'giu');

/**
 * Removes identifying details from free text before reviewers can see it. Runs on the
 * server for every submission so blinding never depends on the browser.
 */
export function scrub(text: string, identity: ApplicantIdentity): string {
  let clean = text
    .replace(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b(?:linkedin|github|gitlab|behance)\.com\/\S+/gi, '[link]')
    .replace(/(?<![\w.])\+?\d[\d\s().-]{8,}\d(?!\w)/g, (match) =>
      match.replace(/\D/g, '').length >= 10 ? '[phone]' : match,
    );
  if (identity.phone.trim()) clean = clean.replace(wholeWord(identity.phone.trim()), '[phone]');
  if (identity.university.trim().length >= 2) {
    clean = clean.replace(wholeWord(identity.university.trim()), '[institution]');
  }
  const fullName = identity.fullName.trim();
  if (fullName.length >= 2) clean = clean.replace(wholeWord(fullName), '[name]');
  for (const part of fullName.split(/\s+/)) {
    if (part.length >= 3) clean = clean.replace(wholeWord(part), '[name]');
  }
  if (/^\d{4}$/.test(identity.graduationYear)) {
    clean = clean.replace(wholeWord(identity.graduationYear), '[year]');
  }
  return clean;
}

/** Quotes values and defuses spreadsheet formulas (=, +, -, @) in user-supplied text. */
export function csv(header: string[], rows: (string | number | null)[][]): string {
  const cell = (value: string | number | null): string => {
    if (value === null) return '';
    if (typeof value === 'number') return String(value);
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}

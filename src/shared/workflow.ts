import type { ApplicationStage, UserRole } from '../types/ats';

export const STAGE_LABELS: Record<ApplicationStage, string> = {
  blind_review: 'Blind Review',
  interview_panel: 'Interview Panel',
  calibration: 'Calibration',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Declined',
  withdrawn: 'Withdrawn',
};

/** Wording shown to the applicant, who should not see internal process names. */
export const CANDIDATE_STAGE_LABELS: Record<ApplicationStage, string> = {
  blind_review: 'In blind review',
  interview_panel: 'Interview stage',
  calibration: 'Final evaluation',
  offer: 'Offer extended',
  hired: 'Hired',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn by you',
};

export const ACTIVE_STAGES: ApplicationStage[] = [
  'blind_review',
  'interview_panel',
  'calibration',
  'offer',
];

/**
 * Moves HR may make by hand. "offer" is reached by creating an offer, "hired" by an
 * accepted offer and "withdrawn" by the candidate, so none of them appear here.
 */
export const HR_TRANSITIONS: Record<ApplicationStage, ApplicationStage[]> = {
  blind_review: ['interview_panel', 'rejected'],
  interview_panel: ['calibration', 'blind_review', 'rejected'],
  calibration: ['interview_panel', 'rejected'],
  offer: [],
  hired: [],
  rejected: ['blind_review'],
  withdrawn: [],
};

export const MIN_DECISION_NOTE = 15;

export function needsDecisionNote(from: ApplicationStage, to: ApplicationStage): boolean {
  return to === 'rejected' || from === 'rejected';
}

export const ROLE_LABELS: Record<UserRole, string> = {
  hr_admin: 'HR Admin',
  panelist: 'Interview Panelist',
  candidate: 'Candidate',
};

export const SOURCES = [
  'Careers page',
  'LinkedIn',
  'Referral',
  'University fair',
  'Job board',
  'Other',
] as const;

/** Created for every accepted offer; HR can add or remove tasks. */
export const ONBOARDING_TASKS = [
  'Sign the employment contract', 'Submit identity and education documents', 'Set up email and equipment',
  'Meet the team and assigned buddy', 'Complete the first-week check-in',
];

export const PASSWORD_MIN = 10;

const COMMON_PASSWORDS = [
  'password', 'qwerty', '123456', 'letmein', 'welcome', 'iloveyou', 'admin', 'abc123', 'pakistan',
];

/** Returns the unmet rules; an empty list means the password is acceptable. */
export function passwordProblems(password: string, email = '', name = ''): string[] {
  const problems: string[] = [];
  const lower = password.toLowerCase();
  if (password.length < PASSWORD_MIN) problems.push(`At least ${PASSWORD_MIN} characters`);
  if (password.length > 128) problems.push('At most 128 characters');
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password))
    problems.push('Upper and lower case letters');
  if (!/\d/.test(password)) problems.push('At least one number');
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  const names = name.toLowerCase().split(/\s+/);
  const personal = [local, ...names].filter((part) => part.length >= 4);
  if (personal.some((part) => lower.includes(part))) problems.push('Must not contain your name or email');
  if (COMMON_PASSWORDS.some((word) => lower.replace(/[^a-z0-9]/g, '').startsWith(word)))
    problems.push('Must not start with a common password');
  return problems;
}

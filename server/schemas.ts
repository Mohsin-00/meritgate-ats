import { z } from 'zod';
import { SOURCES } from '../src/shared/workflow.ts';

const text = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(min, min <= 1 ? `${label} is required.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

const isoDate = (label: string) => z.iso.date({ error: `${label} must be a valid date.` });

export const email = z
  .string({ error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: 'Enter a valid email address.' }));

export const password = z.string({ error: 'Password is required.' }).min(1, 'Password is required.').max(128);

export const loginBody = z.object({ email, password, remember: z.boolean().default(false) });
export const twoFactorBody = z.object({
  challenge: z.string().max(100),
  code: z.string().trim().toUpperCase().max(20),
});
export const registerBody = z.object({
  name: text(2, 80, 'Full name'), email, password,
  // Present when the person says they work here and need staff access.
  staffDepartment: text(2, 80, 'Department').optional(),
});
export const setupBody = z.object({
  companyName: text(2, 60, 'Company name'), name: text(2, 80, 'Full name'), email, password,
  code: z.string().trim().toUpperCase().max(40).default(''),
});
export const templateBody = z.object({ name: text(2, 60, 'Template name'), body: text(10, 2000, 'Template text') });
export const jobAlertBody = z.object({
  keywords: z.string().trim().max(200).default(''),
  department: z.string().trim().max(80).default(''),
});
export const interviewResponseBody = z.object({
  response: z.enum(['confirmed', 'reschedule']),
  note: z.string().trim().max(500).default(''),
});
export const surveyBody = z.object({
  rating: z.number({ error: 'Choose a rating.' }).int().min(1).max(5),
  comment: z.string().trim().max(500).default(''),
});
export const onboardingBody = z.object({ title: text(3, 120, 'Task').optional() });
export const onboardingPatchBody = z.object({ done: z.boolean() });
export const emailBody = z.object({ email });
export const linkBody = z.object({ token: z.string().max(100) });
export const redeemBody = z.object({
  token: z.string().max(100),
  password,
  name: z.string().trim().max(80).default(''),
});

export const profileBody = z.object({
  name: text(2, 80, 'Full name'),
  phone: z.string().trim().max(30).default(''),
  university: z.string().trim().max(120).default(''),
  graduationYear: z.string().trim().regex(/^((19|20)\d{2})?$/, 'Enter a 4-digit year.').default(''),
});
export const changePasswordBody = z.object({ current: password, next: password });
export const passwordBody = z.object({ password });
export const codeBody = z.object({ code: z.string().trim().max(20) });

const question = z.object({
  id: z.string().max(60),
  category: z.enum(['Job Knowledge', 'Behavioral', 'Situational', 'Willingness']),
  prompt: text(8, 600, 'Question prompt'),
  anchor1: text(5, 500, 'Score 1 anchor'),
  anchor3: text(5, 500, 'Score 3 anchor'),
  anchor5: text(5, 500, 'Score 5 anchor'),
});

export const jobBody = z.object({
  title: text(3, 120, 'Job title'),
  department: text(2, 80, 'Department'),
  location: text(2, 80, 'Location'),
  employmentType: z.enum(['Full-Time', 'Part-Time', 'Hybrid', 'Remote']),
  compensationRange: text(3, 80, 'Compensation range'),
  status: z.enum(['draft', 'open', 'closed']),
  openings: z.number().int().min(1).max(500),
  minYears: z.number().int().min(0).max(40),
  closesAt: isoDate('Closing date').nullable(),
  duties: z.array(text(3, 400, 'Duty')).min(2, 'Add at least 2 duties.').max(20),
  requiredSkills: z.array(text(1, 60, 'Skill')).min(2, 'Add at least 2 skills.').max(25),
  educationRequirement: text(3, 200, 'Education requirement'),
  interviewQuestions: z.array(question).min(2, 'Add at least 2 interview questions.').max(12),
});
export const jobStatusBody = z.object({ status: z.enum(['draft', 'open', 'closed']) });

export const applicationBody = z.object({
  jobId: z.string().max(60),
  yearsExperience: z.number().int().min(0, 'Enter 0 to 50 years.').max(50, 'Enter 0 to 50 years.'),
  skills: z.array(text(1, 60, 'Skill')).min(1, 'List at least one skill.').max(25, 'List at most 25 skills.'),
  educationSummary: text(4, 200, 'Qualification'),
  workSummary: text(20, 2000, 'Work summary'),
  screeningAnswers: z.array(z.string().trim().max(1000)).max(5).default([]),
  source: z.enum(SOURCES).default('Careers page'),
  identity: z.object({
    fullName: text(2, 80, 'Full name'),
    email,
    phone: text(7, 30, 'Phone number'),
    university: text(2, 120, 'Institution'),
    graduationYear: z.string().trim().regex(/^(19|20)\d{2}$/, 'Enter a 4-digit graduation year.'),
  }),
});

const stage = z.enum(['blind_review', 'interview_panel', 'calibration', 'rejected']);
const decision = {
  note: z.string().trim().max(1000).default(''),
  feedback: z.string().trim().max(1000).default(''),
};
export const stageBody = z.object({ stage, ...decision });
export const bulkStageBody = z.object({ ids: z.array(z.string().max(60)).min(1).max(100), stage, ...decision });
export const labelsBody = z.object({
  starred: z.boolean().optional(),
  tags: z.array(text(1, 24, 'Tag')).max(8, 'Use at most 8 tags.').optional(),
});
export const noteBody = z.object({ body: text(1, 2000, 'Note') });
export const messageBody = z.object({ body: text(1, 2000, 'Message') });
export const reasonBody = z.object({ reason: text(10, 300, 'Reason') });

export const scorecardBody = z.object({
  ratings: z
    .array(
      z.object({
        questionId: z.string().max(60),
        score: z.number().int().min(1, 'Score every question from 1 to 5.').max(5),
        evidenceNote: text(8, 1000, 'Evidence note'),
      }),
    )
    .min(1)
    .max(12),
  recommendation: z.enum(['strong_hire', 'hire', 'hold', 'no_hire'], {
    error: 'Choose a recommendation.',
  }),
});

export const interviewBody = z.object({
  startsAt: z.iso.datetime({ error: 'Choose a date and time.' }),
  durationMin: z.number().int().min(15).max(240),
  mode: z.enum(['video', 'onsite', 'phone']),
  location: text(2, 300, 'Location or link'),
  panelistIds: z.array(z.string().max(60)).min(1, 'Choose at least one panelist.').max(8),
});

export const offerBody = z.object({
  salary: text(3, 80, 'Salary'),
  startDate: isoDate('Start date'),
  expiresAt: isoDate('Expiry date'),
  message: z.string().trim().max(2000).default(''),
  note: text(15, 1000, 'Decision rationale'),
});
export const offerResponseBody = z.object({ accept: z.boolean() });

export const inviteBody = z.object({
  email,
  role: z.enum(['hr_admin', 'panelist']),
  department: text(2, 80, 'Department'),
});
export const userPatchBody = z.object({
  role: z.enum(['hr_admin', 'panelist']).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  department: text(2, 80, 'Department').optional(),
});

export const settingsBody = z.object({
  companyName: text(2, 60, 'Company name'),
  sessionIdleMinutes: z.number().int().min(5).max(480),
  piiPolicy: z.enum(['calibration', 'any']),
  retentionDays: z.number().int().min(0).max(3650),
  registrationOpen: z.boolean(),
  minScorecards: z.number().int().min(1).max(8),
  announcement: z.string().trim().max(240, 'Keep the announcement under 240 characters.').default(''),
  announcementAudience: z.enum(['everyone', 'staff', 'candidates']).default('everyone'),
});
export const retentionBody = z.object({ confirm: z.boolean() });

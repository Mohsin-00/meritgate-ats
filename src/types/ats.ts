export type UserRole = 'hr_admin' | 'panelist' | 'candidate';
export type StaffRole = Exclude<UserRole, 'candidate'>;

export type EmploymentType = 'Full-Time' | 'Part-Time' | 'Hybrid' | 'Remote';

export type ApplicationStage =
  | 'blind_review'
  | 'interview_panel'
  | 'calibration'
  | 'offer'
  | 'hired'
  | 'rejected'
  | 'withdrawn';

export type Recommendation = 'strong_hire' | 'hire' | 'hold' | 'no_hire';

export type QuestionCategory =
  | 'Job Knowledge'
  | 'Behavioral'
  | 'Situational'
  | 'Willingness';

export type JobStatus = 'draft' | 'open' | 'closed';

export interface BarsQuestion {
  id: string;
  category: QuestionCategory;
  prompt: string;
  anchor1: string;
  anchor3: string;
  anchor5: string;
}

export interface JobRequisition {
  id: string;
  title: string;
  department: string;
  location: string;
  employmentType: EmploymentType;
  compensationRange: string;
  status: JobStatus;
  openings: number;
  minYears: number;
  closesAt: string | null;
  duties: string[];
  requiredSkills: string[];
  educationRequirement: string;
  interviewQuestions: BarsQuestion[];
  createdAt: string;
  updatedAt: string;
}

/** What candidates and the public see: competency areas, never the question script. */
export interface PublicJob
  extends Omit<JobRequisition, 'interviewQuestions' | 'status' | 'updatedAt'> {
  competencies: QuestionCategory[];
  acceptingApplications: boolean;
}

export interface StaffJob extends JobRequisition {
  applicantCount: number;
  hiredCount: number;
}

export interface CandidateApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  department: string;
  blindCode: string;
  yearsExperience: number;
  skills: string[];
  educationSummary: string;
  workSummary: string;
  screeningAnswers: string[];
  skillMatchScore: number;
  stage: ApplicationStage;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
}

export interface StaffApplication extends CandidateApplication {
  source: string;
  starred: boolean;
  tags: string[];
  hasAccount: boolean;
  belowMinYears: boolean;
  scorecardCount: number;
  averageScore: number | null;
  finalDecisionNote: string;
  decidedBy: string;
}

export interface ApplicantIdentity {
  fullName: string;
  email: string;
  phone: string;
  university: string;
  graduationYear: string;
}

export interface QuestionRating {
  questionId: string;
  score: number;
  evidenceNote: string;
}

export interface InterviewScorecard {
  id: string;
  applicationId: string;
  jobId: string;
  panelistUid: string;
  panelistName: string;
  panelistRole: string;
  ratings: QuestionRating[];
  averageScore: number;
  recommendation: Recommendation;
  submittedAt: string;
}

export interface BiasAlert {
  type: 'central_tendency' | 'leniency_severity' | 'panel_divergence';
  severity: 'warning' | 'critical';
  title: string;
  detail: string;
  hrmReference: string;
}

export interface Interview {
  id: string;
  applicationId: string;
  blindCode: string;
  jobTitle: string;
  stage: ApplicationStage;
  startsAt: string;
  durationMin: number;
  mode: 'video' | 'onsite' | 'phone';
  location: string;
  status: 'scheduled' | 'cancelled';
  candidateResponse: 'pending' | 'confirmed' | 'reschedule';
  candidateNote: string;
  panelists: { id: string; name: string; submitted: boolean }[];
}

export interface OnboardingTask {
  id: string;
  title: string;
  doneAt: string | null;
}

export interface Offer {
  id: string;
  applicationId: string;
  salary: string;
  startDate: string;
  message: string;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
  expiresAt: string;
  createdAt: string;
  respondedAt: string | null;
}

export interface TimelineEvent {
  id: number;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  actor: string;
  note: string;
  at: string;
}

export interface AppNote {
  id: string;
  author: string;
  mine: boolean;
  body: string;
  createdAt: string;
}

export interface AppMessage {
  id: string;
  from: 'candidate' | 'hr';
  body: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  link: string;
  createdAt: string;
  read: boolean;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  phone: string;
  university: string;
  graduationYear: string;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** Registered as staff; HR has not decided yet. */
  staffRequestPending: boolean;
}

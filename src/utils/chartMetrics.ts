import type {
  ApplicationStage,
  BarsQuestion,
  CandidateApplication,
  InterviewScorecard,
  JobRequisition,
} from '../types/ats.ts';

export interface FunnelStageMetric {
  stage: ApplicationStage;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface RolePipelineMetric {
  jobId: string;
  title: string;
  department: string;
  applicantCount: number;
  avgSkillMatch: number;
  status: JobRequisition['status'];
}

export interface QuestionPanelSeries {
  questionId: string;
  shortLabel: string;
  category: string;
  scores: {
    panelistName: string;
    score: number;
    color: string;
  }[];
  spread: number;
}

const STAGE_ORDER: { stage: ApplicationStage; label: string; color: string }[] = [
  { stage: 'blind_review', label: 'Blind Review', color: '#D97706' },
  { stage: 'interview_panel', label: 'Interview Panel', color: '#EA580C' },
  { stage: 'calibration', label: 'Calibration', color: '#0891B2' },
  { stage: 'offer', label: 'Offer', color: '#7C3AED' },
  { stage: 'hired', label: 'Hired', color: '#059669' },
  { stage: 'rejected', label: 'Declined', color: '#BE123C' },
  { stage: 'withdrawn', label: 'Withdrawn', color: '#A1A1AA' },
];

export function computePipelineFunnel(
  applications: { stage: ApplicationStage }[],
): FunnelStageMetric[] {
  const total = applications.length;
  return STAGE_ORDER.map((item) => {
    const count = applications.filter((a) => a.stage === item.stage).length;
    const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
    return {
      stage: item.stage,
      label: item.label,
      count,
      percentage,
      color: item.color,
    };
  });
}

export function computeRoleMetrics(
  jobs: Pick<JobRequisition, 'id' | 'title' | 'department' | 'status'>[],
  applications: Pick<CandidateApplication, 'jobId' | 'skillMatchScore'>[],
): RolePipelineMetric[] {
  return jobs.map((job) => {
    const apps = applications.filter((a) => a.jobId === job.id);
    const avgSkillMatch =
      apps.length > 0
        ? Math.round(
            apps.reduce((sum, a) => sum + a.skillMatchScore, 0) / apps.length,
          )
        : 0;
    return {
      jobId: job.id,
      title: job.title,
      department: job.department,
      applicantCount: apps.length,
      avgSkillMatch,
      status: job.status,
    };
  });
}

const PANELIST_COLORS = ['#059669', '#D97706', '#0891B2', '#7C3AED', '#BE123C', '#71717A', '#4F46E5', '#65A30D'];

export function computeCompetencyComparison(
  questions: BarsQuestion[],
  scorecards: InterviewScorecard[],
): QuestionPanelSeries[] {
  return questions.map((question, idx) => {
    const scores = scorecards.map((card, cardIdx) => {
      const rating = card.ratings.find((r) => r.questionId === question.id);
      return {
        panelistName: card.panelistName,
        score: rating ? rating.score : 0,
        color: PANELIST_COLORS[cardIdx % PANELIST_COLORS.length],
      };
    });
    const numericScores = scores.map((s) => s.score).filter((s) => s > 0);
    const spread =
      numericScores.length >= 2
        ? Math.max(...numericScores) - Math.min(...numericScores)
        : 0;
    return {
      questionId: question.id,
      shortLabel: `Q${idx + 1}`,
      category: question.category,
      scores,
      spread,
    };
  });
}

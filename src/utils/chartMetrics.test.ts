import test from 'node:test';
import assert from 'node:assert/strict';
import type { ApplicationStage, BarsQuestion, InterviewScorecard } from '../types/ats.ts';
import {
  computeCompetencyComparison,
  computePipelineFunnel,
  computeRoleMetrics,
} from './chartMetrics.ts';
import {
  SEED_APPLICATIONS,
  SEED_JOBS,
  SEED_SCORECARDS,
} from '../../server/demoData.ts';

test('computePipelineFunnel aggregates stage counts and percentages accurately', () => {
  const funnel = computePipelineFunnel(SEED_APPLICATIONS as { stage: ApplicationStage }[]);
  assert.equal(funnel.length, 7);

  const totalCount = funnel.reduce((sum, item) => sum + item.count, 0);
  assert.equal(totalCount, SEED_APPLICATIONS.length);

  const blind = funnel.find((f) => f.stage === 'blind_review');
  const hired = funnel.find((f) => f.stage === 'hired');
  assert.equal(blind?.count, 1);
  assert.equal(hired?.count, 1);
});

test('computeRoleMetrics computes applicant volume and mean JS match for all 5 engineering jobs', () => {
  const metrics = computeRoleMetrics(SEED_JOBS.map((job) => ({ ...job, status: 'open' as const })), SEED_APPLICATIONS);
  assert.equal(metrics.length, 5);

  const qa = metrics.find((m) => m.jobId === 'job_se_qa_eng');
  assert.equal(qa?.applicantCount, 2);
  assert.equal(qa?.avgSkillMatch, 70);

  const devops = metrics.find((m) => m.jobId === 'job_devops_eng');
  assert.equal(devops?.applicantCount, 1);
  assert.equal(devops?.avgSkillMatch, 100);
});

test('computeCompetencyComparison aligns panelist scores and detects question spread', () => {
  const qaJob = SEED_JOBS.find((j) => j.id === 'job_se_qa_eng');
  assert.ok(qaJob);
  const qaScorecards = SEED_SCORECARDS.filter(
    (s) => s.applicationId === 'app_1041',
  );
  const series = computeCompetencyComparison(
    qaJob.interviewQuestions as BarsQuestion[],
    qaScorecards as InterviewScorecard[],
  );
  assert.equal(series.length, 4);
  assert.equal(series[0].scores.length, 2);
  assert.equal(series[0].spread, 2);
});

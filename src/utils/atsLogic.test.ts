import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBarsAverage,
  computeSkillMatch,
  detectPanelBiasAlerts,
  mentionsSkill,
  sanitizeEducationForBlindView,
  skillsMatch,
  validateApplicationInput,
  validateJobInput,
  validateScorecardInput,
} from './atsLogic.ts';
import type { InterviewScorecard } from '../types/ats.ts';

test('computeSkillMatch accurately calculates matched, missing, and percentage', () => {
  const result = computeSkillMatch(
    ['TypeScript', 'React', 'Test Automation', 'SQL'],
    ['react', 'TypeScript', 'Node.js'],
  );
  assert.equal(result.score, 50);
  assert.deepEqual(result.matched, ['TypeScript', 'React']);
  assert.deepEqual(result.missing, ['Test Automation', 'SQL']);
});

test('sanitizeEducationForBlindView redacts years', () => {
  assert.equal(
    sanitizeEducationForBlindView('BS Software Engineering, Class of 2024'),
    'BS Software Engineering, Class of [Year Redacted]',
  );
});

test('calculateBarsAverage rounds to two decimal places', () => {
  assert.equal(calculateBarsAverage([{ score: 5 }, { score: 4 }, { score: 4 }]), 4.33);
  assert.equal(calculateBarsAverage([]), 0);
});

test('detectPanelBiasAlerts flags Central Tendency and Panel Divergence', () => {
  const cards: InterviewScorecard[] = [
    {
      id: 'sc1',
      applicationId: 'app1',
      jobId: 'job1',
      panelistUid: 'p1',
      panelistName: 'Dr. Ayesha Tariq',
      panelistRole: 'Engineering Lead',
      ratings: [
        { questionId: 'q1', score: 3, evidenceNote: 'Adequate explanation.' },
        { questionId: 'q2', score: 3, evidenceNote: 'Standard example.' },
        { questionId: 'q3', score: 3, evidenceNote: 'Average handling.' },
      ],
      averageScore: 3,
      recommendation: 'hold',
      submittedAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'sc2',
      applicationId: 'app1',
      jobId: 'job1',
      panelistUid: 'p2',
      panelistName: 'Bilal Mahmood',
      panelistRole: 'Product Lead',
      ratings: [
        { questionId: 'q1', score: 5, evidenceNote: 'Strong architecture breakdown.' },
        { questionId: 'q2', score: 4, evidenceNote: 'Clear conflict resolution.' },
        { questionId: 'q3', score: 5, evidenceNote: 'Systematic prioritization.' },
      ],
      averageScore: 4.67,
      recommendation: 'strong_hire',
      submittedAt: '2026-12-01T11:00:00Z',
    },
  ];

  const alerts = detectPanelBiasAlerts(cards);
  assert.ok(alerts.some((a) => a.type === 'central_tendency'));
  assert.ok(alerts.some((a) => a.type === 'panel_divergence'));
});

test('detectPanelBiasAlerts flags Leniency/Severity outlier across 3+ panelists', () => {
  const makeCard = (id: string, name: string, avg: number, score: number): InterviewScorecard => ({
    id,
    applicationId: 'app2',
    jobId: 'job1',
    panelistUid: id,
    panelistName: name,
    panelistRole: 'Panelist',
    ratings: [
      { questionId: 'q1', score, evidenceNote: 'Detailed behavioral notes logged.' },
      { questionId: 'q2', score, evidenceNote: 'Detailed behavioral notes logged.' },
      { questionId: 'q3', score: score === 5 ? 4 : score, evidenceNote: 'Detailed notes.' },
    ],
    averageScore: avg,
    recommendation: avg >= 4 ? 'hire' : 'no_hire',
    submittedAt: '2026-12-01T11:00:00Z',
  });

  const alerts = detectPanelBiasAlerts([
    makeCard('p1', 'Panelist A', 4.5, 5),
    makeCard('p2', 'Panelist B', 4.3, 4),
    makeCard('p3', 'Panelist C', 1.5, 1),
  ]);
  assert.ok(alerts.some((a) => a.type === 'leniency_severity'));
});

test('form validators reject empty or invalid inputs cleanly', () => {
  const jobCheck = validateJobInput({
    title: '',
    department: '',
    compensationRange: '',
    educationRequirement: '',
    dutiesText: 'Only one line',
    skillsText: 'OneSkill',
    questions: [],
  });
  assert.equal(jobCheck.valid, false);
  assert.ok(jobCheck.errors.title);
  assert.ok(jobCheck.errors.dutiesText);

  const appCheck = validateApplicationInput({
    fullName: 'A',
    email: 'bad-email',
    phone: '123',
    university: '',
    graduationYear: '24',
    educationSummary: '',
    yearsExperience: '-2',
    skillsText: '',
    workSummary: 'Too short',
  });
  assert.equal(appCheck.valid, false);
  assert.ok(appCheck.errors.email);
  assert.ok(appCheck.errors.graduationYear);

  const scoreCheck = validateScorecardInput({
    panelistName: 'A',
    ratings: [{ questionId: 'q1', score: 0, evidenceNote: 'short' }],
    recommendation: '',
  });
  assert.equal(scoreCheck.valid, false);
  assert.ok(scoreCheck.errors.rating_q1);
  assert.ok(scoreCheck.errors.note_q1);
});

test('skillsMatch compares whole words, not fragments', () => {
  assert.equal(skillsMatch('Java', 'JavaScript'), false);
  assert.equal(skillsMatch('SQL', 'PostgreSQL'), false);
  assert.equal(skillsMatch('C', 'CSS3'), false);
  assert.equal(skillsMatch('API Testing', 'Testing'), false);
  assert.equal(skillsMatch('REST APIs', 'rest api'), true);
  assert.equal(skillsMatch('HTML5', 'HTML'), true);
  assert.equal(skillsMatch('Node.js', 'NodeJS'), true);
  assert.equal(skillsMatch('CI/CD Pipelines', 'CI/CD'), true);
  assert.equal(skillsMatch('C++', 'c++'), true);
});

test('mentionsSkill ignores words that merely contain a skill', () => {
  assert.equal(mentionsSkill('An excellent digital communicator.', 'Excel'), false);
  assert.equal(mentionsSkill('An excellent digital communicator.', 'Git'), false);
  assert.equal(mentionsSkill('Built it with React, Git and Docker.', 'Docker'), true);
});

/** Fills an empty database with fictional demo data: npm run seed */
import type { ApplicationStage } from '../src/types/ats.ts';
import { SOURCES } from '../src/shared/workflow.ts';
import { computeSkillMatch } from '../src/utils/atsLogic.ts';
import { loadConfig } from './config.ts';
import { Context } from './context.ts';
import { hashPassword, newId } from './crypto.ts';
import { createOnboarding } from './routes/interviews.ts';
import { SEED_APPLICATIONS, SEED_JOBS, SEED_PII, SEED_SCORECARDS } from './demoData.ts';

/** Shared by the demo accounts only. Seeding refuses to run in production. */
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'MeritGate!2026';

export const DEMO_USERS = [
  { id: 'demo-hr-admin', name: 'Mohsin', email: 'mohsin@meritgate.test', role: 'hr_admin', department: 'Human Resources' },
  { id: 'demo-panelist-anila', name: 'Anila', email: 'anila@meritgate.test', role: 'panelist', department: 'Software Engineering' },
  { id: 'demo-panelist-omar', name: 'Omar', email: 'omar@meritgate.test', role: 'panelist', department: 'Platform Engineering' },
  { id: 'cand_uid_sana', name: 'Sana', email: 'sana@meritgate.test', role: 'candidate', department: '' },
  { id: 'cand_uid_malik', name: 'Malik', email: 'malik@meritgate.test', role: 'candidate', department: '' },
  // Registered as staff and waiting for HR.
  { id: 'demo-new-colleague', name: 'Bushra Khalid', email: 'bushra@meritgate.test', role: 'candidate', department: '' },
];

const LOCATIONS = ['Islamabad', 'Lahore', 'Remote (Pakistan)', 'Karachi', 'Islamabad'];
const OPENINGS = [2, 2, 2, 3, 1];
const MIN_YEARS = [2, 3, 1, 3, 3];

/** Extra applicants without portal accounts, so charts and lists have something to show. */
const EXTRA: { name: string; job: number; years: number; have: number; stage: ApplicationStage; appliedDaysAgo: number; closedAfter: number }[] = [
  { name: 'Hira Javed', job: 1, years: 5, have: 5, stage: 'calibration', appliedDaysAgo: 24, closedAfter: 14 },
  { name: 'Usman Tariq', job: 1, years: 1, have: 2, stage: 'rejected', appliedDaysAgo: 40, closedAfter: 5 },
  { name: 'Zara Sheikh', job: 2, years: 2, have: 4, stage: 'interview_panel', appliedDaysAgo: 11, closedAfter: 6 },
  { name: 'Danish Iqbal', job: 2, years: 3, have: 5, stage: 'hired', appliedDaysAgo: 52, closedAfter: 26 },
  { name: 'Maryam Aslam', job: 2, years: 0, have: 3, stage: 'blind_review', appliedDaysAgo: 3, closedAfter: 0 },
  { name: 'Hamza Rauf', job: 3, years: 6, have: 4, stage: 'interview_panel', appliedDaysAgo: 16, closedAfter: 7 },
  { name: 'Iqra Nadeem', job: 3, years: 2, have: 2, stage: 'rejected', appliedDaysAgo: 33, closedAfter: 9 },
  { name: 'Saad Mehmood', job: 4, years: 7, have: 5, stage: 'calibration', appliedDaysAgo: 20, closedAfter: 13 },
  { name: 'Noor Fatima', job: 4, years: 3, have: 3, stage: 'blind_review', appliedDaysAgo: 2, closedAfter: 0 },
  { name: 'Adeel Hussain', job: 0, years: 4, have: 4, stage: 'blind_review', appliedDaysAgo: 5, closedAfter: 0 },
  { name: 'Rabia Anwar', job: 0, years: 1, have: 1, stage: 'rejected', appliedDaysAgo: 28, closedAfter: 4 },
  { name: 'Taha Siddiqui', job: 1, years: 4, have: 4, stage: 'blind_review', appliedDaysAgo: 8, closedAfter: 0 },
];

const PATH: ApplicationStage[] = ['blind_review', 'interview_panel', 'calibration', 'offer', 'hired'];

export async function seed(ctx: Context): Promise<void> {
  const { db } = ctx;
  if (ctx.config.production) throw new Error('Demo data is for development only.');
  if (db.get('SELECT 1 FROM users') || db.get('SELECT 1 FROM jobs')) {
    throw new Error('The database already has data. Delete the data folder first if you want to start over.');
  }
  const passwordHash = await hashPassword(DEMO_PASSWORD, ctx.config.scryptN);
  const daysAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();

  db.tx(() => {
    for (const user of DEMO_USERS) {
      db.run(
        'INSERT INTO users (id, email, name, role, department, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        user.id, user.email, user.name, user.role, user.department, passwordHash, daysAgo(70),
      );
    }
    SEED_JOBS.forEach((job, i) => {
      db.run(
        `INSERT INTO jobs (id, title, department, location, employment_type, compensation, status, openings, min_years,
           closes_at, duties, skills, education, questions, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        job.id, job.title, job.department, LOCATIONS[i], job.employmentType, job.compensationRange, OPENINGS[i], MIN_YEARS[i],
        daysAgo(-45 - i * 5).slice(0, 10), JSON.stringify(job.duties), JSON.stringify(job.requiredSkills),
        job.educationRequirement, JSON.stringify(job.interviewQuestions), daysAgo(60 - i), daysAgo(60 - i),
      );
    });

    const addApplication = (app: {
      id: string; jobId: string; applicantId: string | null; blindCode: string; years: number; skills: string[]; education: string;
      work: string; answers: string[]; stage: ApplicationStage; source: string; note: string; appliedDaysAgo: number; changedDaysAgo: number;
      identity: unknown;
    }): void => {
      const job = SEED_JOBS.find((j) => j.id === app.jobId)!;
      const decided = ['hired', 'rejected'].includes(app.stage);
      db.run(
        `INSERT INTO applications (id, job_id, applicant_id, blind_code, years, skills, education, work_summary, answers, match_score,
           stage, source, decision_note, decided_by, created_at, updated_at, stage_changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        app.id, app.jobId, app.applicantId, app.blindCode, app.years, JSON.stringify(app.skills), app.education, app.work,
        JSON.stringify(app.answers), computeSkillMatch(job.requiredSkills, app.skills).score, app.stage, app.source,
        decided ? app.note : '', decided ? 'Mohsin' : '', daysAgo(app.appliedDaysAgo), daysAgo(app.changedDaysAgo), daysAgo(app.changedDaysAgo),
      );
      ctx.savePii(app.id, app.identity);
      const steps = app.stage === 'rejected' ? ['blind_review', 'rejected'] : PATH.slice(0, PATH.indexOf(app.stage) + 1);
      steps.forEach((stage, i) => {
        const at = app.appliedDaysAgo - ((app.appliedDaysAgo - app.changedDaysAgo) * i) / Math.max(1, steps.length - 1);
        db.run(
          'INSERT INTO stage_events (application_id, from_stage, to_stage, actor, note, at) VALUES (?, ?, ?, ?, ?, ?)',
          app.id, steps[i - 1] ?? null, stage, i === 0 ? 'Candidate' : 'Mohsin', stage === app.stage && decided ? app.note : '', daysAgo(at),
        );
      });
    };

    const addInterview = (appId: string, days: number, panel: string[]): void => {
      const start = new Date(Date.now() + days * 86_400_000);
      start.setUTCHours(6 + (Number.parseInt(appId.slice(-2), 36) % 6 || 0), 0, 0, 0);
      const id = newId('int');
      db.run(
        `INSERT INTO interviews (id, application_id, starts_at, duration_min, mode, location, status, created_at)
         VALUES (?, ?, ?, 45, 'video', 'https://meet.example.com/meritgate', 'scheduled', ?)`,
        id, appId, start.toISOString(), daysAgo(3),
      );
      panel.forEach((user) => db.run('INSERT INTO interview_panelists (interview_id, user_id) VALUES (?, ?)', id, user));
    };

    const addScorecard = (appId: string, userId: string, scores: number[], notes: string[], recommendation: string, days: number): void => {
      const user = DEMO_USERS.find((u) => u.id === userId)!;
      const jobId = db.get('SELECT job_id FROM applications WHERE id = ?', appId)!.job_id;
      const questions = SEED_JOBS.find((j) => j.id === jobId)!.interviewQuestions;
      const ratings = questions.map((q, i) => ({
        questionId: q.id, score: scores[i % scores.length], evidenceNote: notes[i % notes.length],
      }));
      const mean = ratings.reduce((sum, r) => sum + r.score, 0) / ratings.length;
      db.run(
        `INSERT INTO scorecards (id, application_id, panelist_id, panelist_name, panelist_role, ratings, average, recommendation, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId('sc'), appId, userId, user.name, user.department, JSON.stringify(ratings), Math.round(mean * 100) / 100, recommendation, daysAgo(days),
      );
    };

    SEED_APPLICATIONS.forEach((app, i) => {
      const applied = [19, 13, 6, 38][i];
      addApplication({
        id: app.id, jobId: app.jobId, applicantId: app.applicantUid, blindCode: app.blindCode, years: app.yearsExperience,
        skills: app.skills, education: app.educationSummary, work: app.workSummary, answers: app.screeningAnswers,
        stage: app.stage as ApplicationStage, source: SOURCES[i % 3], note: app.finalDecisionNote, appliedDaysAgo: applied,
        changedDaysAgo: [4, 7, 6, 12][i], identity: SEED_PII[app.id as keyof typeof SEED_PII],
      });
    });
    addInterview('app_1041', -5, ['demo-panelist-anila', 'demo-panelist-omar']);
    addInterview('app_1042', -1, ['demo-panelist-anila', 'demo-panelist-omar']);
    addInterview('app_1044', -20, ['demo-panelist-anila']);
    for (const card of SEED_SCORECARDS) {
      addScorecard(
        card.applicationId, card.panelistUid === 'demo-hr-admin' ? 'demo-panelist-omar' : card.panelistUid,
        card.ratings.map((r) => r.score), card.ratings.map((r) => r.evidenceNote), card.recommendation, card.applicationId === 'app_1044' ? 19 : 4,
      );
    }
    db.run(
      `INSERT INTO offers (id, application_id, salary, start_date, message, status, expires_at, created_at, responded_at)
       VALUES (?, 'app_1044', 'PKR 290,000 / month', ?, 'We would love to have you on the platform team.', 'accepted', ?, ?, ?)`,
      newId('off'), daysAgo(-20).slice(0, 10), daysAgo(5).slice(0, 10), daysAgo(15), daysAgo(12),
    );

    EXTRA.forEach((person, i) => {
      const job = SEED_JOBS[person.job];
      const id = `app_2${String(i).padStart(3, '0')}`;
      const handle = person.name.toLowerCase().replace(/\s+/g, '.');
      addApplication({
        id, jobId: job.id, applicantId: null, blindCode: `CAND-${52_310 + i * 137}`, years: person.years,
        skills: [...job.requiredSkills.slice(0, person.have), 'Git'], education: 'BS Computer Science',
        work: `Delivered production work across ${job.requiredSkills.slice(0, 2).join(' and ')} for ${person.years || 'under one'} year(s), including ${job.duties[0].charAt(0).toLowerCase()}${job.duties[0].slice(1)}`,
        answers: [], stage: person.stage, source: SOURCES[i % SOURCES.length],
        note: person.stage === 'hired'
          ? 'Strong skill match and consistent panel scores with concrete delivery evidence.'
          : 'Required skills for this role were not evidenced in the application.',
        appliedDaysAgo: person.appliedDaysAgo, changedDaysAgo: person.appliedDaysAgo - person.closedAfter,
        identity: {
          fullName: person.name, email: `${handle}@meritgate.test`, phone: `+92-300-55502${String(i).padStart(2, '0')}`,
          university: 'Example University', graduationYear: String(2024 - person.years),
        },
      });
      if (['calibration', 'hired'].includes(person.stage)) {
        addInterview(id, -(person.appliedDaysAgo - person.closedAfter) - 1 - i, ['demo-panelist-anila', 'demo-panelist-omar']);
        const notes = ['Gave a specific example with measurable results.', 'Explained the trade-offs and how they checked the outcome.'];
        addScorecard(id, 'demo-panelist-anila', [5, 4, 4], notes, 'hire', person.appliedDaysAgo - person.closedAfter);
        addScorecard(id, 'demo-panelist-omar', [4, 4, 3], notes, 'hire', person.appliedDaysAgo - person.closedAfter);
      }
      if (person.stage === 'interview_panel') addInterview(id, 1 + i / 2, [i % 2 ? 'demo-panelist-omar' : 'demo-panelist-anila']);
    });

    for (const id of ['app_1044', 'app_2003']) {
      createOnboarding(ctx, id);
      db.run(`UPDATE onboarding_tasks SET done_at = ?, done_by = 'Mohsin' WHERE application_id = ? AND position < 2`, daysAgo(3), id);
    }
    const surveys: [string, number, string][] = [
      ['app_2003', 5, 'I knew what would be asked and why.'], ['app_2001', 4, 'Clear feedback, even though it was a no.'],
      ['app_2006', 3, 'Fair, but the first reply took a while.'], ['app_2010', 4, ''],
    ];
    for (const [id, rating, comment] of surveys) {
      db.run('INSERT INTO experience_surveys (application_id, rating, comment, created_at) VALUES (?, ?, ?, ?)', id, rating, comment, daysAgo(10));
    }
    db.run(
      `INSERT INTO access_requests (id, email, name, role, department, reason, created_at)
       VALUES (?, 'bushra@meritgate.test', 'Bushra Khalid', 'panelist', 'Data Engineering', '', ?)`,
      newId('req'), daysAgo(1),
    );

    ctx.notify('demo-hr-admin', 'Welcome to MeritGate', 'Your demo workspace is ready.', '/app');
    ctx.audit(null, { action: 'system.demo_seeded' });
  });
}

if (import.meta.main) {
  const ctx = new Context(loadConfig());
  try {
    await seed(ctx);
    console.log('Demo data created. Accounts and the shared demo password are in server/seed.ts.');
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    ctx.db.close();
  }
}

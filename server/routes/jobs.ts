import { Router } from 'express';
import type { StaffJob } from '../../src/types/ats.ts';
import { HttpError, type Context } from '../context.ts';
import { newId } from '../crypto.ts';
import type { Row } from '../db.ts';
import * as schema from '../schemas.ts';
import { me, parse, requireRole } from '../security.ts';
import { isAccepting, jobFrom, publicJobFrom } from '../serialize.ts';

const STAFF_JOBS = `
  SELECT j.*,
         (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS applicant_count,
         (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.stage = 'hired') AS hired_count
    FROM jobs j`;

const staffJobFrom = (row: Row): StaffJob => ({
  ...jobFrom(row), applicantCount: row.applicant_count, hiredCount: row.hired_count,
});

/** Tells candidates with a matching alert that a role has opened. */
function announceJob(ctx: Context, row: Row): void {
  if (!isAccepting(row)) return;
  const job = jobFrom(row);
  const haystack = [job.title, job.department, job.location, ...job.requiredSkills].join(' ').toLowerCase();
  const alerts = ctx.db.all(
    `SELECT a.* FROM job_alerts a JOIN users u ON u.id = a.user_id WHERE u.status = 'active' AND u.role = 'candidate'`,
  );
  for (const alert of alerts) {
    const keywords = String(alert.keywords).toLowerCase().split(',').map((word) => word.trim()).filter(Boolean);
    const wanted =
      (!alert.department || alert.department === job.department) &&
      (keywords.length === 0 || keywords.some((word) => haystack.includes(word)));
    if (wanted) ctx.notify(alert.user_id, 'New role for you', `${job.title} · ${job.location}`, `/app/jobs/${job.id}`);
  }
}

export function publicRoutes(ctx: Context): Router {
  const router = Router();
  const { db } = ctx;

  router.get('/public/meta', (req, res) => {
    const settings = ctx.settings();
    const needsSetup = !ctx.hasAdmin();
    const { announcementAudience: audience } = settings;
    const role = req.user?.role;
    const inAudience =
      audience === 'everyone' || role === 'hr_admin' ||
      (audience === 'staff' ? role === 'panelist' : role === 'candidate');
    res.json({
      companyName: settings.companyName,
      registrationOpen: settings.registrationOpen,
      needsSetup,
      setupCodeRequired: needsSetup && ctx.setupCode !== null,
      canLoadDemo: needsSetup && ctx.setupCode === null && !db.get('SELECT 1 FROM users') && !db.get('SELECT 1 FROM jobs'),
      announcement: inAudience ? settings.announcement : '',
    });
  });

  router.get('/public/jobs', (_req, res) => {
    const rows = db.all(`SELECT * FROM jobs WHERE status = 'open' ORDER BY created_at DESC`);
    res.json({ jobs: rows.filter(isAccepting).map(publicJobFrom) });
  });

  router.get('/public/jobs/:id', (req, res) => {
    const row = db.get(`SELECT * FROM jobs WHERE id = ? AND status <> 'draft'`, req.params.id);
    if (!row) throw new HttpError(404, 'This role is no longer available.');
    res.json({ job: publicJobFrom(row) });
  });

  router.get('/job-alert', requireRole('candidate'), (req, res) => {
    res.json({ alert: db.get('SELECT keywords, department FROM job_alerts WHERE user_id = ?', me(req).id) ?? null });
  });
  router.put('/job-alert', requireRole('candidate'), (req, res) => {
    const body = parse(schema.jobAlertBody, req.body);
    db.run(
      `INSERT INTO job_alerts (user_id, keywords, department, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET keywords = excluded.keywords, department = excluded.department`,
      me(req).id, body.keywords, body.department, ctx.now(),
    );
    res.json({ ok: true });
  });
  router.delete('/job-alert', requireRole('candidate'), (req, res) => {
    db.run('DELETE FROM job_alerts WHERE user_id = ?', me(req).id);
    res.json({ ok: true });
  });

  router.get('/saved-jobs', requireRole('candidate'), (req, res) => {
    const rows = db.all('SELECT job_id FROM saved_jobs WHERE user_id = ?', me(req).id);
    res.json({ jobIds: rows.map((row) => row.job_id) });
  });
  router.put('/saved-jobs/:id', requireRole('candidate'), (req, res) => {
    if (!db.get(`SELECT 1 FROM jobs WHERE id = ? AND status <> 'draft'`, String(req.params.id))) {
      throw new HttpError(404, 'Role not found.');
    }
    db.run('INSERT OR IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)', me(req).id, String(req.params.id));
    res.json({ ok: true });
  });
  router.delete('/saved-jobs/:id', requireRole('candidate'), (req, res) => {
    db.run('DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?', me(req).id, String(req.params.id));
    res.json({ ok: true });
  });
  return router;
}

export function jobRoutes(ctx: Context): Router {
  const router = Router();
  const { db } = ctx;
  router.use(requireRole('hr_admin'));

  const find = (id: string): Row => {
    const row = db.get(`${STAFF_JOBS} WHERE j.id = ?`, id);
    if (!row) throw new HttpError(404, 'Job requisition not found.');
    return row;
  };

  /** The same rules whether the status changes from the list or from the edit form. */
  const assertStatus = (job: Row, status: string, openings: number): void => {
    if (status === 'draft' && job.applicant_count > 0) {
      throw new HttpError(409, 'A role with applicants cannot go back to draft. Close it instead.');
    }
    if (openings < job.hired_count) {
      throw new HttpError(409, `${job.hired_count} people were already hired for this role, so it needs at least that many openings.`, {
        openings: 'Fewer than the number hired.',
      });
    }
    if (status === 'open' && openings <= job.hired_count) {
      throw new HttpError(409, 'Every opening is filled. Increase the number of openings before reopening this role.');
    }
  };

  router.get('/', (_req, res) => {
    res.json({ jobs: db.all(`${STAFF_JOBS} ORDER BY j.created_at DESC`).map(staffJobFrom) });
  });
  router.get('/:id', (req, res) => {
    res.json({ job: staffJobFrom(find(req.params.id)) });
  });

  router.post('/', (req, res) => {
    const job = parse(schema.jobBody, req.body);
    const id = newId('job');
    const now = ctx.now();
    db.run(
      `INSERT INTO jobs (id, title, department, location, employment_type, compensation, status, openings,
         min_years, closes_at, duties, skills, education, questions, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, job.title, job.department, job.location, job.employmentType, job.compensationRange, job.status,
      job.openings, job.minYears, job.closesAt, JSON.stringify(job.duties), JSON.stringify(job.requiredSkills),
      job.educationRequirement, JSON.stringify(job.interviewQuestions), now, now,
    );
    ctx.audit(req, { action: 'job.created', target: job.title });
    announceJob(ctx, find(id));
    res.status(201).json({ job: staffJobFrom(find(id)) });
  });

  router.put('/:id', (req, res) => {
    const job = parse(schema.jobBody, req.body);
    const existing = find(req.params.id);
    assertStatus(existing, job.status, job.openings);
    const questions = JSON.stringify(job.interviewQuestions);
    // Changing the script mid-process would mean candidates were asked different questions.
    if (
      questions !== existing.questions &&
      db.get(
        `SELECT 1 FROM scorecards s JOIN applications a ON a.id = s.application_id WHERE a.job_id = ?`,
        existing.id,
      )
    ) {
      throw new HttpError(
        409,
        'Interview questions are locked because candidates have already been scored on them. Duplicate the job to use a new script.',
      );
    }
    db.run(
      `UPDATE jobs SET title = ?, department = ?, location = ?, employment_type = ?, compensation = ?, status = ?,
         openings = ?, min_years = ?, closes_at = ?, duties = ?, skills = ?, education = ?, questions = ?, updated_at = ?
       WHERE id = ?`,
      job.title, job.department, job.location, job.employmentType, job.compensationRange, job.status, job.openings,
      job.minYears, job.closesAt, JSON.stringify(job.duties), JSON.stringify(job.requiredSkills),
      job.educationRequirement, questions, ctx.now(), existing.id,
    );
    ctx.audit(req, { action: 'job.updated', target: job.title });
    if (existing.status !== 'open') announceJob(ctx, find(existing.id));
    res.json({ job: staffJobFrom(find(existing.id)) });
  });

  router.post('/:id/status', (req, res) => {
    const { status } = parse(schema.jobStatusBody, req.body);
    const job = find(req.params.id);
    assertStatus(job, status, job.openings);
    db.run('UPDATE jobs SET status = ?, updated_at = ? WHERE id = ?', status, ctx.now(), job.id);
    ctx.audit(req, { action: 'job.status_changed', target: job.title, detail: `${job.status} → ${status}` });
    if (job.status !== 'open') announceJob(ctx, find(job.id));
    res.json({ job: staffJobFrom(find(job.id)) });
  });

  router.post('/:id/duplicate', (req, res) => {
    const job = find(req.params.id);
    const id = newId('job');
    const now = ctx.now();
    db.run(
      `INSERT INTO jobs (id, title, department, location, employment_type, compensation, status, openings,
         min_years, closes_at, duties, skills, education, questions, created_at, updated_at)
       SELECT ?, substr(title, 1, 112) || ' (copy)', department, location, employment_type, compensation, 'draft',
         openings, min_years, NULL, duties, skills, education, questions, ?, ? FROM jobs WHERE id = ?`,
      id, now, now, job.id,
    );
    ctx.audit(req, { action: 'job.duplicated', target: job.title });
    res.status(201).json({ job: staffJobFrom(find(id)) });
  });

  router.delete('/:id', (req, res) => {
    const job = find(req.params.id);
    if (job.applicant_count > 0) {
      throw new HttpError(409, 'This role has applicants, so its records must be kept. Close it instead.');
    }
    db.run('DELETE FROM jobs WHERE id = ?', job.id);
    ctx.audit(req, { action: 'job.deleted', target: job.title });
    res.json({ ok: true });
  });
  return router;
}

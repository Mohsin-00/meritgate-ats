import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { STAGE_LABELS } from '../../src/shared/workflow.ts';
import { computeSkillMatch } from '../../src/utils/atsLogic.ts';
import type { ApplicationStage } from '../../src/types/ats.ts';
import { HttpError, type Context } from '../context.ts';
import { newId, newToken, sha256 } from '../crypto.ts';
import type { Row } from '../db.ts';
import { deleteCandidate, eraseExpired, exportAccount, retentionCandidates } from '../privacy.ts';
import * as schema from '../schemas.ts';
import { clearSessionCookie, me, parse, requireRole } from '../security.ts';
import { APPLICATION_SELECT, csv } from '../serialize.ts';
import { anonymous, confirmPassword } from './auth.ts';

const INVITE_HOURS = 72;
const RESET_HOURS = 2;
const DAY = 86_400_000;
const MIN_SURVEYS = 3;

const average = (values: number[]): number | null =>
  values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;

export function adminRoutes(ctx: Context): Router {
  const router = Router();
  const { db } = ctx;
  const hr = requireRole('hr_admin');

  // ---- Personal data rights (any signed-in user) --------------------------------
  router.get('/account/export', requireRole(), (req, res) => {
    ctx.audit(req, { action: 'account.exported', ...anonymous(me(req).role) });
    res.attachment('my-meritgate-data.json').json(exportAccount(ctx, me(req).id));
  });
  router.post('/account/delete', requireRole('candidate'), async (req, res) => {
    await confirmPassword(ctx, req, parse(schema.passwordBody, req.body).password);
    deleteCandidate(ctx, me(req).id);
    ctx.audit(req, { action: 'account.deleted', ...anonymous('candidate') });
    clearSessionCookie(ctx, res);
    res.json({ ok: true });
  });

  // ---- Global search -------------------------------------------------------------
  router.get('/search', hr, (req, res) => {
    const term = String(req.query.q ?? '').trim().slice(0, 60);
    if (term.length < 2) {
      res.json({ candidates: [], jobs: [] });
      return;
    }
    const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
    const candidates = db.all(
      `${APPLICATION_SELECT} WHERE a.blind_code LIKE ? ESCAPE '\\' OR a.skills LIKE ? ESCAPE '\\' OR a.tags LIKE ? ESCAPE '\\'
        OR j.title LIKE ? ESCAPE '\\' ORDER BY a.updated_at DESC LIMIT 8`,
      like, like, like, like,
    );
    const jobs = db.all(
      `SELECT id, title, department FROM jobs WHERE title LIKE ? ESCAPE '\\' OR department LIKE ? ESCAPE '\\' LIMIT 6`, like, like,
    );
    res.json({
      candidates: candidates.map((row) => ({
        id: row.id, blindCode: row.blind_code, jobTitle: row.job_title, stage: STAGE_LABELS[row.stage as ApplicationStage],
      })),
      jobs,
    });
  });

  const admin = Router();
  admin.use(hr);
  router.use('/admin', admin);

  // ---- Team ----------------------------------------------------------------------
  const createLink = (kind: 'invite' | 'reset', values: {
    email: string; role?: string; department?: string; userId?: string; hours: number;
  }): { path: string; expiresAt: string } => {
    const token = newToken();
    const expiresAt = new Date(Date.now() + values.hours * 3_600_000).toISOString();
    db.run('DELETE FROM account_links WHERE kind = ? AND email = ? AND used_at IS NULL', kind, values.email);
    db.run(
      `INSERT INTO account_links (id, token_hash, kind, user_id, email, role, department, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('lnk'), sha256(token), kind, values.userId ?? null, values.email, values.role ?? null,
      values.department ?? '', ctx.now(), expiresAt,
    );
    // The token sits in the URL fragment, which browsers never send to servers or logs.
    return { path: `/${kind === 'invite' ? 'join' : 'reset'}#${token}`, expiresAt };
  };

  const activeAdmins = (): number =>
    Number(db.get(`SELECT COUNT(*) AS n FROM users WHERE role = 'hr_admin' AND status = 'active'`)!.n);

  admin.get('/users', (_req, res) => {
    const users = db.all(
      `SELECT u.*, r.requested_at FROM users u LEFT JOIN reset_requests r ON r.user_id = u.id
        ORDER BY CASE u.role WHEN 'hr_admin' THEN 0 WHEN 'panelist' THEN 1 ELSE 2 END, u.name`,
    );
    const invites = db.all(
      `SELECT * FROM account_links WHERE kind = 'invite' AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC`, ctx.now(),
    );
    res.json({
      users: users.map((u) => ({
        id: u.id, name: u.name, email: u.email, role: u.role, department: u.department, status: u.status,
        twoFactorEnabled: Boolean(u.totp_enabled), lastLoginAt: u.last_login_at, resetRequestedAt: u.requested_at,
      })),
      requests: db.all(
        'SELECT r.*, u.id AS user_id FROM access_requests r JOIN users u ON u.email = r.email ORDER BY r.created_at',
      ).map((r) => ({ id: r.id, userId: r.user_id, department: r.department, createdAt: r.created_at })),
      invites: invites.map((i) => ({ id: i.id, email: i.email, role: i.role, department: i.department, expiresAt: i.expires_at })),
    });
  });

  admin.post('/invites', (req, res) => {
    const body = parse(schema.inviteBody, req.body);
    if (db.get('SELECT 1 FROM users WHERE email = ?', body.email)) {
      throw new HttpError(409, 'Someone already has an account with this email.', { email: 'Already registered.' });
    }
    const link = createLink('invite', { ...body, hours: INVITE_HOURS });
    ctx.audit(req, { action: 'team.invited', target: body.email, detail: body.role });
    res.status(201).json(link);
  });

  admin.delete('/invites/:id', (req, res) => {
    db.run(`DELETE FROM account_links WHERE id = ? AND kind = 'invite' AND used_at IS NULL`, req.params.id);
    ctx.audit(req, { action: 'team.invite_revoked' });
    res.json({ ok: true });
  });

  /** A former applicant with staff access could look up their own evaluation. */
  const assertNeverApplied = (userId: string): void => {
    if (db.get('SELECT 1 FROM applications WHERE applicant_id = ?', userId)) {
      throw new HttpError(409, 'This person has applied for a role here, so their candidate account cannot become staff. Invite a separate work email instead.');
    }
  };

  admin.delete('/access-requests/:id', (req, res) => {
    const request = db.get('SELECT * FROM access_requests WHERE id = ?', req.params.id);
    if (request) {
      db.run('DELETE FROM access_requests WHERE id = ?', request.id);
      ctx.audit(req, { action: 'team.access_declined', target: request.email });
      const user = db.get('SELECT id FROM users WHERE email = ?', request.email);
      if (user) ctx.notify(user.id, 'Staff access was not approved', 'You can still use this account to apply for roles.', '/app');
    }
    res.json({ ok: true });
  });

  admin.patch('/users/:id', (req, res) => {
    const body = parse(schema.userPatchBody, req.body);
    const user = db.get('SELECT * FROM users WHERE id = ?', req.params.id);
    if (!user) throw new HttpError(404, 'User not found.');
    if (user.id === me(req).id && (body.role || body.status)) {
      throw new HttpError(409, 'You cannot change your own role or access. Ask another HR admin.');
    }
    if (body.role && user.role === 'candidate') assertNeverApplied(user.id);
    const losesAdmin = user.role === 'hr_admin' && user.status === 'active' &&
      (body.status === 'disabled' || body.role === 'panelist');
    if (losesAdmin && activeAdmins() <= 1) throw new HttpError(409, 'The workspace needs at least one active HR admin.');
    const next = {
      role: body.role ?? user.role, status: body.status ?? user.status, department: body.department ?? user.department,
    };
    db.tx(() => {
      db.run('UPDATE users SET role = ?, status = ?, department = ? WHERE id = ?', next.role, next.status, next.department, user.id);
      if (next.status === 'disabled' || next.role !== user.role) db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
      if (next.role !== 'candidate') db.run('DELETE FROM access_requests WHERE email = ?', user.email);
      ctx.audit(req, {
        action: 'team.user_updated',
        target: next.role === 'candidate' ? 'Candidate account' : user.name,
        detail: `role ${next.role}, ${next.status}`,
      });
    });
    res.json({ ok: true });
  });

  admin.post('/users/:id/reset-link', (req, res) => {
    const user = db.get(`SELECT * FROM users WHERE id = ? AND status = 'active'`, req.params.id);
    if (!user) throw new HttpError(404, 'Active user not found.');
    const link = createLink('reset', { email: user.email, userId: user.id, hours: RESET_HOURS });
    ctx.audit(req, { action: 'team.reset_link_created', target: user.role === 'candidate' ? 'Candidate account' : user.name });
    res.status(201).json(link);
  });

  // ---- Audit log -----------------------------------------------------------------
  const auditFilter = (query: Record<string, unknown>): { where: string; params: string[] } => {
    const term = `%${String(query.q ?? '').trim().slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`;
    const area = String(query.area ?? '').replace(/[^a-z0-9]/g, '');
    return {
      where: `WHERE (actor LIKE ? ESCAPE '\\' OR target LIKE ? ESCAPE '\\' OR detail LIKE ? ESCAPE '\\' OR action LIKE ? ESCAPE '\\')
              ${area ? 'AND action LIKE ?' : ''}`,
      params: [term, term, term, term, ...(area ? [`${area}.%`] : [])],
    };
  };
  const auditRow = (row: Row) => ({
    id: row.id, at: row.at, actor: row.actor, actorRole: row.actor_role, action: row.action,
    target: row.target, detail: row.detail, ip: row.ip,
  });

  admin.get('/audit', (req, res) => {
    const { where, params } = auditFilter(req.query);
    const pageSize = 50;
    const page = Math.max(0, Math.floor(Number(req.query.page)) || 0);
    const total = Number(db.get(`SELECT COUNT(*) AS n FROM audit_log ${where}`, ...params)!.n);
    const rows = db.all(`SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, pageSize, page * pageSize);
    res.json({ entries: rows.map(auditRow), total, pageSize });
  });
  admin.get('/audit/verify', (_req, res) => {
    res.json(ctx.verifyAudit());
  });
  admin.get('/audit.csv', (req, res) => {
    const { where, params } = auditFilter(req.query);
    const rows = db.all(`SELECT * FROM audit_log ${where} ORDER BY id DESC`, ...params);
    ctx.audit(req, { action: 'export.audit', detail: `${rows.length} rows` });
    res.attachment('meritgate-audit.csv').type('text/csv').send(
      csv(['ID', 'Time (UTC)', 'Actor', 'Role', 'Action', 'Target', 'Detail', 'IP'],
        rows.map((r) => [r.id, r.at, r.actor, r.actor_role, r.action, r.target, r.detail, r.ip])),
    );
  });

  // ---- Settings, retention, backup -------------------------------------------------
  admin.get('/settings', (_req, res) => {
    const settings = ctx.settings();
    res.json({ settings, retentionDue: settings.retentionDays ? retentionCandidates(ctx, settings.retentionDays).length : 0 });
  });
  admin.put('/settings', (req, res) => {
    const next = parse(schema.settingsBody, req.body);
    const previous = ctx.settings();
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((key) => next[key] !== previous[key]);
    ctx.saveSettings(next);
    if (changed.length) {
      ctx.audit(req, {
        action: 'settings.updated',
        detail: changed.map((key) => `${key}: ${previous[key]} → ${next[key]}`).join('; '),
      });
    }
    res.json({ settings: next });
  });
  admin.post('/retention', (req, res) => {
    const { retentionDays } = ctx.settings();
    if (!retentionDays) throw new HttpError(409, 'Set a retention period first.');
    if (!parse(schema.retentionBody, req.body).confirm) throw new HttpError(400, 'Confirm the erasure.');
    const erased = eraseExpired(ctx, retentionDays);
    ctx.audit(req, { action: 'privacy.retention_run', detail: `${erased} identity records erased` });
    res.json({ erased });
  });
  admin.post('/backup', async (req, res) => {
    await confirmPassword(ctx, req, parse(schema.passwordBody, req.body).password);
    ctx.audit(req, { action: 'export.backup' });
    const file = path.join(ctx.config.dataDir, `backup-${newId('tmp')}.db`);
    db.run('VACUUM INTO ?', file);
    res.download(file, `meritgate-backup-${ctx.now().slice(0, 10)}.db`, () => fs.rmSync(file, { force: true }));
  });

  // ---- Message templates -------------------------------------------------------------
  admin.get('/templates', (_req, res) => {
    res.json({ templates: db.all('SELECT id, name, body FROM message_templates ORDER BY name') });
  });
  admin.post('/templates', (req, res) => {
    const body = parse(schema.templateBody, req.body);
    if (Number(db.get('SELECT COUNT(*) AS n FROM message_templates')!.n) >= 50) throw new HttpError(409, 'Delete a template before adding another.');
    db.run('INSERT INTO message_templates (id, name, body, created_at) VALUES (?, ?, ?, ?)', newId('tpl'), body.name, body.body, ctx.now());
    res.status(201).json({ ok: true });
  });
  admin.put('/templates/:id', (req, res) => {
    const body = parse(schema.templateBody, req.body);
    if (!db.run('UPDATE message_templates SET name = ?, body = ? WHERE id = ?', body.name, body.body, req.params.id)) {
      throw new HttpError(404, 'Template not found.');
    }
    res.json({ ok: true });
  });
  admin.delete('/templates/:id', (req, res) => {
    db.run('DELETE FROM message_templates WHERE id = ?', req.params.id);
    res.json({ ok: true });
  });

  /** The latest pipeline moves, for the dashboard. */
  admin.get('/activity', (_req, res) => {
    const rows = db.all(
      `SELECT e.id, e.application_id, e.to_stage, e.actor, e.at, e.from_stage, a.blind_code, j.title AS job_title
         FROM stage_events e JOIN applications a ON a.id = e.application_id JOIN jobs j ON j.id = a.job_id
        ORDER BY e.at DESC, e.id DESC LIMIT 8`,
    );
    res.json({
      accessRequests: Number(db.get('SELECT COUNT(*) AS n FROM access_requests')!.n),
      events: rows.map((row) => ({
        id: row.id, applicationId: row.application_id, blindCode: row.blind_code, jobTitle: row.job_title,
        isNew: row.from_stage === null, toStage: row.to_stage, actor: row.actor, at: row.at,
      })),
    });
  });

  // ---- Analytics -------------------------------------------------------------------
  admin.get('/analytics', (_req, res) => {
    const apps = db.all(APPLICATION_SELECT);
    const events = db.all('SELECT * FROM stage_events ORDER BY application_id, id');
    const reached = new Map<string, Set<string>>();
    const daysInStage = new Map<string, number[]>();
    let previous: Row | null = null;
    for (const event of events) {
      if (!reached.has(event.application_id)) reached.set(event.application_id, new Set());
      reached.get(event.application_id)!.add(event.to_stage);
      if (previous?.application_id === event.application_id) {
        const days = (Date.parse(event.at) - Date.parse(previous!.at)) / DAY;
        daysInStage.set(previous!.to_stage, [...(daysInStage.get(previous!.to_stage) ?? []), days]);
      }
      previous = event;
    }
    const order: ApplicationStage[] = ['blind_review', 'interview_panel', 'calibration', 'offer', 'hired'];
    // Counts everyone who got at least this far, so later stages can never exceed earlier ones.
    const funnel = order.map((stage, index) => ({
      stage, label: stage === 'blind_review' ? 'Applied' : STAGE_LABELS[stage],
      count: apps.filter((app) => order.slice(index).some((later) => index === 0 || reached.get(app.id)?.has(later))).length,
    }));
    const group = (key: (app: Row) => string) => {
      const groups = new Map<string, Row[]>();
      for (const app of apps) groups.set(key(app), [...(groups.get(key(app)) ?? []), app]);
      return [...groups]
        .map(([label, rows]) => ({
          label, applications: rows.length, hires: rows.filter((r) => r.stage === 'hired').length,
          averageMatch: average(rows.map((r) => r.match_score)) ?? 0,
        }))
        .sort((a, b) => b.applications - a.applications);
    };
    const weekStart = (iso: string): string => {
      const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      return date.toISOString().slice(0, 10);
    };
    const thisWeek = Date.parse(weekStart(ctx.now()));
    const weekly = Array.from({ length: 8 }, (_, i) => new Date(thisWeek - (7 - i) * 7 * DAY).toISOString().slice(0, 10)).map(
      (week) => ({ week, count: apps.filter((app) => weekStart(app.created_at) === week).length }),
    );
    const cards = db.all('SELECT panelist_name, panelist_id, average FROM scorecards');
    const raters = [...new Set(cards.map((c) => c.panelist_id))].map((id) => {
      const own = cards.filter((c) => c.panelist_id === id);
      const mean = own.reduce((sum, c) => sum + c.average, 0) / own.length;
      return { name: own[0].panelist_name, scorecards: own.length, average: Math.round(mean * 100) / 100 };
    });
    // Which required skills applicants most often lack: a sign the role asks too much, or is advertised in the wrong place.
    const skillGaps = db.all(`SELECT id, title, skills FROM jobs WHERE status = 'open'`).flatMap((job) => {
      const applicants = apps.filter((app) => app.job_id === job.id);
      return (JSON.parse(job.skills) as string[]).map((skill) => ({
        skill, role: job.title as string, applicants: applicants.length,
        missing: applicants.filter((app) => computeSkillMatch([skill], JSON.parse(app.skills)).score === 0).length,
      }));
    }).filter((gap) => gap.missing > 0).sort((a, b) => b.missing / b.applicants - a.missing / a.applicants || b.missing - a.missing).slice(0, 8);
    const surveys = db.all('SELECT rating, comment FROM experience_surveys ORDER BY rating, comment');
    const showSurveys = surveys.length >= MIN_SURVEYS;
    const offers = db.all('SELECT status FROM offers');
    const answered = offers.filter((o) => ['accepted', 'declined'].includes(o.status)).length;
    res.json({
      totals: {
        applications: apps.length,
        active: apps.filter((a) => ['blind_review', 'interview_panel', 'calibration', 'offer'].includes(a.stage)).length,
        hires: apps.filter((a) => a.stage === 'hired').length,
        daysToHire: average(apps.filter((a) => a.stage === 'hired').map((a) => (Date.parse(a.stage_changed_at) - Date.parse(a.created_at)) / DAY)),
        offerAcceptance: answered ? Math.round((offers.filter((o) => o.status === 'accepted').length / answered) * 100) : null,
      },
      funnel,
      stageDays: order.slice(0, 4).map((stage) => ({ label: STAGE_LABELS[stage], days: average(daysInStage.get(stage) ?? []) })),
      bySource: group((app) => app.source),
      byRole: group((app) => app.job_title),
      weekly,
      skillGaps,
      // Small groups would reveal who said what, so nothing is shown until enough people answer.
      experience: {
        responses: surveys.length, needed: MIN_SURVEYS,
        average: showSurveys ? average(surveys.map((s) => s.rating)) : null,
        ratings: showSurveys ? [1, 2, 3, 4, 5].map((rating) => surveys.filter((s) => s.rating === rating).length) : [],
        comments: showSurveys ? surveys.map((s) => s.comment).filter(Boolean) : [],
      },
      raters,
      raterAverage: cards.length ? Math.round((cards.reduce((s, c) => s + c.average, 0) / cards.length) * 100) / 100 : null,
    });
  });

  return router;
}

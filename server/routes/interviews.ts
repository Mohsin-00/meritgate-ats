import { Router, type Request } from 'express';
import { ONBOARDING_TASKS } from '../../src/shared/workflow.ts';
import type { ApplicantIdentity, Interview, Offer } from '../../src/types/ats.ts';
import { HttpError, type AuthUser, type Context } from '../context.ts';
import { newId } from '../crypto.ts';
import type { Row } from '../db.ts';
import * as schema from '../schemas.ts';
import { me, parse, requireRole } from '../security.ts';
import { scrub } from '../serialize.ts';
import { loadApplication, moveStage } from './applications.ts';

const PAST_GRACE_MS = 10 * 60_000;

export const INTERVIEW_SELECT = `
  SELECT i.*, a.blind_code, a.stage, j.title AS job_title
    FROM interviews i
    JOIN applications a ON a.id = i.application_id
    JOIN jobs j ON j.id = a.job_id`;

export function interviewsFrom(ctx: Context, rows: Row[], viewer: AuthUser): Interview[] {
  return rows.map((row) => ({
    id: row.id,
    applicationId: row.application_id,
    blindCode: row.blind_code,
    jobTitle: row.job_title,
    stage: row.stage,
    startsAt: row.starts_at,
    durationMin: row.duration_min,
    mode: row.mode,
    location: row.location,
    status: row.status,
    candidateResponse: row.candidate_response,
    candidateNote: viewer.role === 'panelist' ? '' : row.candidate_note,
    panelists: ctx.db
      .all(
        `SELECT u.id, u.name,
                EXISTS (SELECT 1 FROM scorecards s WHERE s.application_id = ? AND s.panelist_id = u.id) AS submitted
           FROM interview_panelists p JOIN users u ON u.id = p.user_id WHERE p.interview_id = ? ORDER BY u.name`,
        row.application_id, row.id,
      )
      .map((p) => ({
        id: viewer.role === 'candidate' ? '' : p.id,
        name: p.name,
        submitted: viewer.role === 'candidate' ? false : Boolean(p.submitted),
      })),
  }));
}

export const offerFrom = (row: Row): Offer => ({
  id: row.id,
  applicationId: row.application_id,
  salary: row.salary,
  startDate: row.start_date,
  message: row.message,
  status: row.status,
  expiresAt: row.expires_at,
  createdAt: row.created_at,
  respondedAt: row.responded_at,
});

/** Lapses unanswered offers at the end of their expiry date (UTC). */
export function expireOffers(ctx: Context): void {
  const today = ctx.now().slice(0, 10);
  const lapsed = ctx.db.all(
    `SELECT o.id AS offer_id, a.id, a.stage, a.blind_code, a.applicant_id FROM offers o
       JOIN applications a ON a.id = o.application_id WHERE o.status = 'pending' AND o.expires_at < ?`,
    today,
  );
  for (const row of lapsed) {
    ctx.db.tx(() => {
      const now = ctx.now();
      ctx.db.run(`UPDATE offers SET status = 'expired' WHERE id = ?`, row.offer_id);
      ctx.db.run(
        `UPDATE applications SET stage = 'calibration', updated_at = ?, stage_changed_at = ? WHERE id = ?`,
        now, now, row.id,
      );
      ctx.db.run(
        `INSERT INTO stage_events (application_id, from_stage, to_stage, actor, note, at) VALUES (?, ?, 'calibration', 'System', 'Offer expired', ?)`,
        row.id, row.stage, now,
      );
      ctx.audit(null, { action: 'offer.expired', target: row.blind_code });
      ctx.notifyHr('Offer expired', `${row.blind_code} did not respond in time.`, `/app/candidates/${row.id}`);
      ctx.notify(row.applicant_id, 'Offer expired', 'Your offer passed its response date.', `/app/applications/${row.id}`);
    });
  }
}

const REMINDER_MS = 24 * 3_600_000;

/** Reminds the panel and the candidate once, a day before the interview. */
export function sendReminders(ctx: Context): void {
  const due = ctx.db.all(
    `${INTERVIEW_SELECT.replace('a.stage,', 'a.stage, a.applicant_id,')}
      WHERE i.status = 'scheduled' AND i.reminded_at IS NULL AND i.starts_at > ? AND i.starts_at <= ?`,
    ctx.now(), new Date(Date.now() + REMINDER_MS).toISOString(),
  );
  for (const row of due) {
    ctx.db.tx(() => {
      ctx.db.run('UPDATE interviews SET reminded_at = ? WHERE id = ?', ctx.now(), row.id);
      for (const p of ctx.db.all('SELECT user_id FROM interview_panelists WHERE interview_id = ?', row.id)) {
        ctx.notify(p.user_id, 'Interview within a day', `${row.blind_code} · ${row.job_title}`, `/app/scoring/${row.application_id}`);
      }
      ctx.notify(row.applicant_id, 'Interview within a day', `For your ${row.job_title} application.`, '/app/interviews');
    });
  }
}

export function createOnboarding(ctx: Context, applicationId: string): void {
  ONBOARDING_TASKS.forEach((title, position) => {
    ctx.db.run(
      'INSERT INTO onboarding_tasks (id, application_id, title, position) VALUES (?, ?, ?, ?)',
      newId('onb'), applicationId, title, position,
    );
  });
}

const icsText = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsTime = (iso: string): string => iso.replace(/[-:]/g, '').replace(/\.\d+/, '');

export function interviewRoutes(ctx: Context): Router {
  const router = Router();
  const { db } = ctx;
  router.use(requireRole());
  const hr = requireRole('hr_admin');

  const find = (req: Request): Row => {
    const row = db.get(`${INTERVIEW_SELECT} WHERE i.id = ?`, String(req.params.id));
    if (!row) throw new HttpError(404, 'Interview not found.');
    loadApplication(ctx, req, row.application_id); // Applies the viewer's access rules.
    return row;
  };

  router.get('/interviews', (req, res) => {
    const user = me(req);
    const filter = {
      hr_admin: ['1 = 1'],
      panelist: [`EXISTS (SELECT 1 FROM interview_panelists p WHERE p.interview_id = i.id AND p.user_id = ?)`, user.id],
      candidate: ['a.applicant_id = ?', user.id],
    }[user.role];
    const rows = db.all(`${INTERVIEW_SELECT} WHERE ${filter[0]} ORDER BY i.starts_at`, ...filter.slice(1));
    res.json({ interviews: interviewsFrom(ctx, rows, user) });
  });

  /** People HR can put on a panel. */
  router.get('/panelists', hr, (_req, res) => {
    const rows = db.all(
      `SELECT id, name, department, role FROM users WHERE role <> 'candidate' AND status = 'active' ORDER BY name`,
    );
    res.json({ panelists: rows });
  });

  const saveInterview = (req: Request, app: Row, existingId?: string): string => {
    const body = parse(schema.interviewBody, req.body);
    if (!['interview_panel', 'calibration'].includes(app.stage)) {
      throw new HttpError(409, 'Move the candidate to the interview stage before scheduling.');
    }
    const start = Date.parse(body.startsAt);
    if (start < Date.now() - PAST_GRACE_MS) throw new HttpError(400, 'Choose a time in the future.', { startsAt: 'In the past.' });
    const startsAt = new Date(start).toISOString();
    const end = start + body.durationMin * 60_000;
    const panelistIds = [...new Set(body.panelistIds)];
    for (const id of panelistIds) {
      if (!db.get(`SELECT 1 FROM users WHERE id = ? AND role <> 'candidate' AND status = 'active'`, id)) {
        throw new HttpError(400, 'One of the chosen panelists is no longer available.');
      }
    }
    // Nobody can be in two interviews at once, whether interviewing or being interviewed.
    const sameDay = db.all(
      `SELECT i.id, i.starts_at, i.duration_min, i.application_id, p.user_id, u.name
         FROM interviews i JOIN interview_panelists p ON p.interview_id = i.id JOIN users u ON u.id = p.user_id
        WHERE i.status = 'scheduled' AND i.id <> ? AND i.starts_at BETWEEN ? AND ?`,
      existingId ?? '', new Date(start - 86_400_000).toISOString(), new Date(end).toISOString(),
    );
    for (const other of sameDay) {
      const otherStart = Date.parse(other.starts_at);
      const overlaps = otherStart < end && start < otherStart + other.duration_min * 60_000;
      if (!overlaps) continue;
      if (other.application_id === app.id) throw new HttpError(409, 'This candidate already has an interview at that time.');
      if (panelistIds.includes(other.user_id)) {
        throw new HttpError(409, `${other.name} is already interviewing someone at that time.`);
      }
    }
    const id = existingId ?? newId('int');
    // Someone told about an interview today does not also need a reminder about it.
    const remindedAt = start - Date.now() < REMINDER_MS ? ctx.now() : null;
    const before = existingId ? db.all('SELECT user_id FROM interview_panelists WHERE interview_id = ?', id).map((p) => p.user_id) : [];
    db.tx(() => {
      if (existingId) {
        db.run(
          `UPDATE interviews SET starts_at = ?, duration_min = ?, mode = ?, location = ?, reminded_at = ?,
             candidate_response = 'pending', candidate_note = '' WHERE id = ?`,
          startsAt, body.durationMin, body.mode, body.location, remindedAt, id,
        );
        db.run('DELETE FROM interview_panelists WHERE interview_id = ?', id);
      } else {
        db.run(
          `INSERT INTO interviews (id, application_id, starts_at, duration_min, mode, location, status, created_at, reminded_at)
           VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
          id, app.id, startsAt, body.durationMin, body.mode, body.location, ctx.now(), remindedAt,
        );
      }
      const verb = existingId ? 'rescheduled' : 'scheduled';
      for (const userId of panelistIds) {
        db.run('INSERT INTO interview_panelists (interview_id, user_id) VALUES (?, ?)', id, userId);
        if (userId !== me(req).id) {
          ctx.notify(userId, `Interview ${verb}`, `${app.blind_code} · ${app.job_title}`, `/app/scoring/${app.id}`);
        }
      }
      for (const userId of before) {
        if (!panelistIds.includes(userId) && userId !== me(req).id) {
          ctx.notify(userId, 'You are off an interview panel', `${app.blind_code} · ${app.job_title}`, '/app/interviews');
        }
      }
      ctx.notify(app.applicant_id, `Interview ${verb}`, `For your ${app.job_title} application.`, `/app/applications/${app.id}`);
      ctx.audit(req, { action: `interview.${verb}`, target: app.blind_code, detail: startsAt });
    });
    return id;
  };

  const assertUnscored = (interview: Row): void => {
    const scored = db.get(
      `SELECT 1 FROM scorecards s JOIN interview_panelists p ON p.user_id = s.panelist_id
        WHERE s.application_id = ? AND p.interview_id = ?`,
      interview.application_id, interview.id,
    );
    if (scored) throw new HttpError(409, 'This interview has been scored, so its record is locked.');
  };

  router.post('/applications/:id/interviews', hr, (req, res) => {
    res.status(201).json({ id: saveInterview(req, loadApplication(ctx, req, String(req.params.id))) });
  });

  router.put('/interviews/:id', hr, (req, res) => {
    const interview = find(req);
    if (interview.status !== 'scheduled') throw new HttpError(409, 'This interview was cancelled.');
    assertUnscored(interview);
    saveInterview(req, loadApplication(ctx, req, interview.application_id), interview.id);
    res.json({ ok: true });
  });

  /** The candidate confirms the time or asks for another one. */
  router.post('/interviews/:id/response', requireRole('candidate'), (req, res) => {
    const body = parse(schema.interviewResponseBody, req.body);
    const interview = find(req);
    if (interview.status !== 'scheduled') throw new HttpError(409, 'This interview was cancelled.');
    if (interview.starts_at < ctx.now()) throw new HttpError(409, 'This interview has already started.');
    if (body.response === 'reschedule' && body.note.length < 5) {
      throw new HttpError(400, 'Tell HR which times would suit you.', { note: 'Suggest at least one other time.' });
    }
    const identity = ctx.readPii<ApplicantIdentity>(interview.application_id);
    db.run(
      'UPDATE interviews SET candidate_response = ?, candidate_note = ? WHERE id = ?',
      body.response, identity ? scrub(body.note, identity) : body.note, interview.id,
    );
    ctx.notifyHr(
      body.response === 'confirmed' ? 'Interview confirmed' : 'Another interview time requested',
      `${interview.blind_code} · ${interview.job_title}`, `/app/candidates/${interview.application_id}`,
    );
    res.json({ ok: true });
  });

  router.post('/interviews/:id/cancel', hr, (req, res) => {
    const interview = find(req);
    assertUnscored(interview);
    db.tx(() => {
      db.run(`UPDATE interviews SET status = 'cancelled' WHERE id = ?`, interview.id);
      for (const p of db.all('SELECT user_id FROM interview_panelists WHERE interview_id = ?', interview.id)) {
        if (p.user_id !== me(req).id) {
          ctx.notify(p.user_id, 'Interview cancelled', `${interview.blind_code} · ${interview.job_title}`, '/app/interviews');
        }
      }
      const app = loadApplication(ctx, req, interview.application_id);
      ctx.notify(app.applicant_id, 'Interview cancelled', `For your ${app.job_title} application.`, `/app/applications/${app.id}`);
      ctx.audit(req, { action: 'interview.cancelled', target: interview.blind_code });
    });
    res.json({ ok: true });
  });

  router.get('/interviews/:id/calendar.ics', (req, res) => {
    const row = find(req);
    const end = new Date(Date.parse(row.starts_at) + row.duration_min * 60_000).toISOString();
    const summary =
      me(req).role === 'candidate' ? `Interview: ${row.job_title}` : `Interview ${row.blind_code}: ${row.job_title}`;
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MeritGate//ATS//EN', 'BEGIN:VEVENT',
      `UID:${row.id}@meritgate`, `DTSTAMP:${icsTime(ctx.now())}`, `DTSTART:${icsTime(row.starts_at)}`,
      `DTEND:${icsTime(end)}`, `SUMMARY:${icsText(summary)}`, `LOCATION:${icsText(row.location)}`,
      `STATUS:${row.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT', 'END:VCALENDAR',
    ];
    res.attachment('interview.ics').type('text/calendar').send(`${lines.join('\r\n')}\r\n`);
  });

  // ---- Offers -----------------------------------------------------------------
  router.post('/applications/:id/offer', hr, (req, res) => {
    const body = parse(schema.offerBody, req.body);
    const app = loadApplication(ctx, req, String(req.params.id));
    const { minScorecards } = ctx.settings();
    if (app.stage !== 'calibration') throw new HttpError(409, 'Offers can only be made from calibration.');
    if (app.scorecard_count < minScorecards) {
      throw new HttpError(409, `At least ${minScorecards} scorecards are required before an offer.`);
    }
    const today = ctx.now().slice(0, 10);
    if (body.expiresAt < today) throw new HttpError(400, 'The response date must be in the future.', { expiresAt: 'In the past.' });
    if (body.startDate < today) throw new HttpError(400, 'The start date must be in the future.', { startDate: 'In the past.' });
    const seats = db.get(
      `SELECT j.openings, (SELECT COUNT(*) FROM applications x WHERE x.job_id = j.id AND x.stage IN ('hired','offer')) AS taken
         FROM jobs j WHERE j.id = ?`,
      app.job_id,
    )!;
    if (seats.taken >= seats.openings) {
      throw new HttpError(409, 'Every opening for this role is already filled or has an offer out.');
    }
    db.tx(() => {
      db.run(
        `INSERT INTO offers (id, application_id, salary, start_date, message, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
        newId('off'), app.id, body.salary, body.startDate, body.message, body.expiresAt, ctx.now(),
      );
      moveStage(ctx, req, app, 'offer', { note: body.note });
      ctx.notify(app.applicant_id, 'You have an offer', `Review your offer for ${app.job_title}.`, `/app/applications/${app.id}`);
    });
    res.status(201).json({ ok: true });
  });

  const pendingOffer = (req: Request): Row => {
    expireOffers(ctx);
    const offer = db.get('SELECT * FROM offers WHERE id = ?', String(req.params.id));
    if (!offer) throw new HttpError(404, 'Offer not found.');
    loadApplication(ctx, req, offer.application_id);
    if (offer.status !== 'pending') throw new HttpError(409, `This offer is already ${offer.status}.`);
    return offer;
  };

  router.post('/offers/:id/respond', requireRole('candidate', 'hr_admin'), (req, res) => {
    const { accept } = parse(schema.offerResponseBody, req.body);
    const offer = pendingOffer(req);
    const app = loadApplication(ctx, req, offer.application_id);
    const byHr = me(req).role === 'hr_admin';
    if (byHr && app.applicant_id !== null) {
      throw new HttpError(403, 'Only the candidate can answer this offer.');
    }
    db.tx(() => {
      db.run(
        'UPDATE offers SET status = ?, responded_at = ? WHERE id = ?', accept ? 'accepted' : 'declined', ctx.now(), offer.id,
      );
      const actor = byHr ? me(req).name : 'Candidate';
      moveStage(ctx, req, app, accept ? 'hired' : 'withdrawn', { actor, note: accept ? '' : 'Offer declined' });
      ctx.notifyHr(
        accept ? 'Offer accepted' : 'Offer declined',
        `${app.blind_code} ${accept ? 'accepted' : 'declined'} the ${app.job_title} offer.`,
        `/app/candidates/${app.id}`, me(req).id,
      );
      if (accept) {
        createOnboarding(ctx, app.id);
        const job = db.get(
          `SELECT openings, status, (SELECT COUNT(*) FROM applications x WHERE x.job_id = jobs.id AND x.stage = 'hired') AS hired
             FROM jobs WHERE id = ?`, app.job_id,
        )!;
        if (job.status === 'open' && job.hired >= job.openings) {
          db.run(`UPDATE jobs SET status = 'closed', updated_at = ? WHERE id = ?`, ctx.now(), app.job_id);
          ctx.audit(null, { action: 'job.auto_closed', target: app.job_title, detail: 'All openings filled' });
          ctx.notifyHr('Role filled', `${app.job_title} closed: every opening is filled.`, '/app/jobs');
        }
      }
    });
    res.json({ ok: true });
  });

  router.post('/offers/:id/withdraw', hr, (req, res) => {
    const offer = pendingOffer(req);
    const app = loadApplication(ctx, req, offer.application_id);
    db.tx(() => {
      db.run(`UPDATE offers SET status = 'withdrawn', responded_at = ? WHERE id = ?`, ctx.now(), offer.id);
      moveStage(ctx, req, app, 'calibration', { note: 'Offer withdrawn' });
      ctx.notify(app.applicant_id, 'Offer withdrawn', `The ${app.job_title} offer is no longer open.`, `/app/applications/${app.id}`);
    });
    res.json({ ok: true });
  });

  return router;
}

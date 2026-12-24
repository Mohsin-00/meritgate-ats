import { HttpError, type Context } from './context.ts';
import type { ApplicantIdentity } from '../src/types/ats.ts';
import { applicationFrom, APPLICATION_SELECT } from './serialize.ts';
import { sessionUser } from './routes/auth.ts';

const ERASED = '[Erased for privacy]';

/** Destroys identity and free text while keeping the anonymous decision record. */
function eraseApplication(ctx: Context, applicationId: string): void {
  ctx.db.run('DELETE FROM application_pii WHERE application_id = ?', applicationId);
  ctx.db.run('DELETE FROM messages WHERE application_id = ?', applicationId);
  ctx.db.run(`UPDATE interviews SET candidate_note = '' WHERE application_id = ?`, applicationId);
  ctx.db.run(`UPDATE experience_surveys SET comment = '' WHERE application_id = ?`, applicationId);
  ctx.db.run(
    `UPDATE applications SET education = ?, work_summary = ?, answers = '[]', applicant_id = NULL WHERE id = ?`,
    ERASED, ERASED, applicationId,
  );
}

/** Closed, unsuccessful applications older than the retention period that still hold identity. */
export function retentionCandidates(ctx: Context, days: number): string[] {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
  return ctx.db
    .all(
      `SELECT a.id FROM applications a JOIN application_pii p ON p.application_id = a.id
        WHERE a.stage IN ('rejected','withdrawn') AND a.stage_changed_at < ?`,
      cutoff,
    )
    .map((row) => row.id);
}

export function eraseExpired(ctx: Context, days: number): number {
  const ids = retentionCandidates(ctx, days);
  ctx.db.tx(() => ids.forEach((id) => eraseApplication(ctx, id)));
  return ids.length;
}

export function exportAccount(ctx: Context, userId: string): unknown {
  const { db } = ctx;
  const applications = db.all(`${APPLICATION_SELECT} WHERE a.applicant_id = ?`, userId).map((row) => ({
    ...applicationFrom(row),
    identity: ctx.readPii<ApplicantIdentity>(row.id),
    messages: db.all('SELECT from_role, body, created_at FROM messages WHERE application_id = ? ORDER BY created_at', row.id),
    interviews: db.all('SELECT starts_at, duration_min, mode, location, status, candidate_response, candidate_note FROM interviews WHERE application_id = ?', row.id),
    survey: db.get('SELECT rating, comment, created_at FROM experience_surveys WHERE application_id = ?', row.id) ?? null,
    offers: db.all('SELECT salary, start_date, status, expires_at, responded_at FROM offers WHERE application_id = ?', row.id),
  }));
  return {
    exportedAt: ctx.now(),
    account: sessionUser(ctx, db.get('SELECT * FROM users WHERE id = ?', userId)!),
    savedJobs: db.all('SELECT j.title FROM saved_jobs s JOIN jobs j ON j.id = s.job_id WHERE s.user_id = ?', userId).map((r) => r.title),
    jobAlert: db.get('SELECT keywords, department FROM job_alerts WHERE user_id = ?', userId) ?? null,
    applications,
  };
}

export function deleteCandidate(ctx: Context, userId: string): void {
  const { db } = ctx;
  const user = db.get('SELECT role FROM users WHERE id = ?', userId);
  if (user?.role !== 'candidate') {
    throw new HttpError(403, 'Staff accounts are disabled by an HR administrator, so their decisions stay attributable.');
  }
  db.tx(() => {
    for (const app of db.all('SELECT id, stage, blind_code FROM applications WHERE applicant_id = ?', userId)) {
      if (!['hired', 'rejected', 'withdrawn'].includes(app.stage)) {
        const now = ctx.now();
        db.run(`UPDATE offers SET status = 'declined', responded_at = ? WHERE application_id = ? AND status = 'pending'`, now, app.id);
        db.run(`UPDATE interviews SET status = 'cancelled' WHERE application_id = ? AND starts_at > ?`, app.id, now);
        db.run(`UPDATE applications SET stage = 'withdrawn', updated_at = ?, stage_changed_at = ? WHERE id = ?`, now, now, app.id);
        db.run(
          `INSERT INTO stage_events (application_id, from_stage, to_stage, actor, note, at) VALUES (?, ?, 'withdrawn', 'Candidate', 'Account deleted', ?)`,
          app.id, app.stage, now,
        );
        ctx.notifyHr('Application withdrawn', `${app.blind_code} deleted their account.`, `/app/candidates/${app.id}`);
      }
      eraseApplication(ctx, app.id);
    }
    db.run('DELETE FROM access_requests WHERE email = (SELECT email FROM users WHERE id = ?)', userId);
    db.run('DELETE FROM users WHERE id = ?', userId);
  });
}

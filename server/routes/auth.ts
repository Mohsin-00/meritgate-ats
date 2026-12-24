import { Router, type Request } from 'express';
import QRCode from 'qrcode';
import { passwordProblems } from '../../src/shared/workflow.ts';
import type { SessionUser } from '../../src/types/ats.ts';
import { HttpError, type Context } from '../context.ts';
import { createAdmin } from '../createAdmin.ts';
import { DEMO_USERS, seed } from '../seed.ts';
import {
  hashPassword,
  newId,
  newRecoveryCodes,
  newToken,
  newTotpSecret,
  sha256,
  verifyPassword,
  verifyTotp,
} from '../crypto.ts';
import type { Row } from '../db.ts';
import * as schema from '../schemas.ts';
import {
  assertNotThrottled,
  clearFailures,
  clearSessionCookie,
  limiter,
  me,
  parse,
  recordFailure,
  requireRole,
  startSession,
} from '../security.ts';

const CHALLENGE_MINUTES = 5;
const CHALLENGE_ATTEMPTS = 5;
const MAX_ACCESS_REQUESTS = 50;
const BAD_LOGIN = 'Email or password is incorrect.';

export const isStaffRequestPending = (ctx: Context, userId: string): boolean =>
  Boolean(ctx.db.get('SELECT 1 FROM access_requests r JOIN users u ON u.email = r.email WHERE u.id = ?', userId));

export function sessionUser(ctx: Context, row: Row): SessionUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    department: row.department,
    phone: row.phone,
    university: row.university,
    graduationYear: row.graduation_year,
    twoFactorEnabled: Boolean(row.totp_enabled),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    staffRequestPending: isStaffRequestPending(ctx, row.id),
  };
}

export function requireStrongPassword(password: string, email: string, name: string): void {
  const problems = passwordProblems(password, email, name);
  if (problems.length > 0) {
    throw new HttpError(400, `Choose a stronger password: ${problems.join('; ').toLowerCase()}.`, {
      password: problems.join('. '),
    });
  }
}

/** Applicants are recorded without a name so the log cannot be used to unblind them. */
export const anonymous = (role: string) =>
  role === 'candidate' ? { actor: 'Candidate', actorRole: 'candidate' } : {};

/** Confirms the signed-in user's password before a sensitive change, with throttling. */
export async function confirmPassword(ctx: Context, req: Request, password: string): Promise<Row> {
  const user = ctx.db.get('SELECT * FROM users WHERE id = ?', me(req).id);
  if (!user) throw new HttpError(401, 'Please sign in to continue.');
  assertNotThrottled(ctx, req, user.email);
  if (!(await verifyPassword(password, user.password_hash))) {
    recordFailure(ctx, req, user.email);
    throw new HttpError(400, 'Your current password is incorrect.', {
      password: 'Incorrect password.',
    });
  }
  return user;
}

/** Accepts an authenticator code or a single-use recovery code. */
function checkSecondFactor(ctx: Context, user: Row, code: string): boolean {
  const step = verifyTotp(ctx.openTotp(user.id, user.totp_secret), code, user.totp_last_step);
  if (step !== null) {
    ctx.db.run('UPDATE users SET totp_last_step = ? WHERE id = ?', step, user.id);
    return true;
  }
  return (
    ctx.db.run(
      'DELETE FROM recovery_codes WHERE user_id = ? AND code_hash = ?',
      user.id,
      sha256(code.toUpperCase()),
    ) === 1
  );
}

export function authRoutes(ctx: Context): Router {
  const router = Router();
  const { db } = ctx;
  const attempts = limiter(ctx, 15, 40);
  // Verified for unknown emails too, so response time does not reveal which accounts exist.
  const decoyHash = hashPassword(newToken(), ctx.config.scryptN);

  router.get('/auth/me', (req, res) => {
    const row = req.user && db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    res.json({ user: row ? sessionUser(ctx, row) : null });
  });

  router.post('/auth/login', attempts, async (req, res) => {
    const body = parse(schema.loginBody, req.body);
    assertNotThrottled(ctx, req, body.email);
    const user = db.get('SELECT * FROM users WHERE email = ?', body.email);
    const valid = await verifyPassword(body.password, user?.password_hash ?? (await decoyHash));
    if (!user || !valid) {
      recordFailure(ctx, req, body.email);
      ctx.audit(req, {
        action: 'auth.login_failed',
        ...(user && user.role !== 'candidate'
          ? { actor: user.name, actorRole: user.role }
          : { actor: 'Unknown', actorRole: 'none' }),
      });
      throw new HttpError(401, BAD_LOGIN);
    }
    if (user.status !== 'active') {
      throw new HttpError(403, 'This account is disabled. Contact your HR administrator.');
    }
    if (user.totp_enabled) {
      const challenge = newToken();
      db.run('DELETE FROM login_challenges WHERE expires_at < ? OR user_id = ?', ctx.now(), user.id);
      db.run(
        'INSERT INTO login_challenges (token_hash, user_id, remember, expires_at) VALUES (?, ?, ?, ?)',
        sha256(challenge), user.id, body.remember ? 1 : 0,
        new Date(Date.now() + CHALLENGE_MINUTES * 60_000).toISOString(),
      );
      res.json({ twoFactor: true, challenge });
      return;
    }
    clearFailures(ctx, req, body.email);
    startSession(ctx, req, res, user.id, body.remember);
    ctx.audit(req, { action: 'auth.login', actor: user.name, actorRole: user.role, ...anonymous(user.role) });
    res.json({ user: sessionUser(ctx, user) });
  });

  router.post('/auth/2fa', attempts, (req, res) => {
    const body = parse(schema.twoFactorBody, req.body);
    const hash = sha256(body.challenge);
    const challenge = db.get(
      'SELECT * FROM login_challenges WHERE token_hash = ? AND expires_at > ?', hash, ctx.now(),
    );
    const user = challenge && db.get('SELECT * FROM users WHERE id = ?', challenge.user_id);
    if (!challenge || !user || user.status !== 'active' || !user.totp_enabled) {
      throw new HttpError(401, 'This sign-in expired. Enter your password again.');
    }
    // Attempts across challenges count too, or a known password would allow endless guessing.
    assertNotThrottled(ctx, req, user.email);
    if (!checkSecondFactor(ctx, user, body.code)) {
      recordFailure(ctx, req, user.email);
      if (challenge.attempts + 1 >= CHALLENGE_ATTEMPTS) {
        db.run('DELETE FROM login_challenges WHERE token_hash = ?', hash);
      } else {
        db.run('UPDATE login_challenges SET attempts = attempts + 1 WHERE token_hash = ?', hash);
      }
      throw new HttpError(401, 'That code is not valid. Check your authenticator app.');
    }
    db.run('DELETE FROM login_challenges WHERE token_hash = ?', hash);
    clearFailures(ctx, req, user.email);
    startSession(ctx, req, res, user.id, Boolean(challenge.remember));
    ctx.audit(req, {
      action: 'auth.login', detail: 'Two-factor verified',
      actor: user.name, actorRole: user.role, ...anonymous(user.role),
    });
    res.json({ user: sessionUser(ctx, user) });
  });

  router.post('/auth/register', limiter(ctx, 60, 10), async (req, res) => {
    if (!ctx.settings().registrationOpen) {
      throw new HttpError(403, 'New candidate registrations are currently closed.');
    }
    const body = parse(schema.registerBody, req.body);
    requireStrongPassword(body.password, body.email, body.name);
    const passwordHash = await hashPassword(body.password, ctx.config.scryptN);
    if (db.get('SELECT 1 FROM users WHERE email = ?', body.email)) {
      throw new HttpError(409, 'An account with this email already exists. Sign in instead.', {
        email: 'Already registered.',
      });
    }
    const id = newId('usr');
    db.tx(() => {
      // Nobody gets staff access by registering. HR approves it and chooses the role.
      db.run(
        `INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, ?, 'candidate', ?, ?)`,
        id, body.email, body.name, passwordHash, ctx.now(),
      );
      ctx.audit(req, { action: 'auth.register', ...anonymous('candidate') });
      if (!body.staffDepartment) return;
      if (Number(db.get('SELECT COUNT(*) AS n FROM access_requests')!.n) >= MAX_ACCESS_REQUESTS) {
        throw new HttpError(429, 'Too many staff requests are waiting. Contact HR directly.');
      }
      db.run(
        `INSERT INTO access_requests (id, email, name, role, department, reason, created_at) VALUES (?, ?, ?, 'panelist', ?, '', ?)`,
        newId('req'), body.email, body.name, body.staffDepartment, ctx.now(),
      );
      ctx.audit(req, { action: 'team.access_requested', target: body.email, actor: body.name, actorRole: 'none' });
      ctx.notifyHr('Staff access requested', `${body.name} asked to join ${body.staffDepartment}.`, '/app/team');
    });
    startSession(ctx, req, res, id, false);
    res.status(201).json({ user: sessionUser(ctx, db.get('SELECT * FROM users WHERE id = ?', id)!) });
  });

  // ---- First run -----------------------------------------------------------------
  /** Creates the first HR admin. Closed for good once one exists. */
  router.post('/auth/setup', limiter(ctx, 15, 10), async (req, res) => {
    const body = parse(schema.setupBody, req.body);
    if (ctx.hasAdmin()) throw new HttpError(409, 'This workspace already has an HR admin. Sign in instead.');
    if (ctx.setupCode && sha256(body.code) !== sha256(ctx.setupCode)) {
      throw new HttpError(403, 'That setup code is not right. Copy it from the server log.', { code: 'Not the current code.' });
    }
    requireStrongPassword(body.password, body.email, body.name);
    const id = await createAdmin(ctx, body, true);
    ctx.saveSettings({ ...ctx.settings(), companyName: body.companyName });
    startSession(ctx, req, res, id, false);
    res.status(201).json({ user: sessionUser(ctx, db.get('SELECT * FROM users WHERE id = ?', id)!) });
  });

  /** Fills an empty local workspace with fictional data and signs in as its HR admin. */
  router.post('/auth/demo', limiter(ctx, 15, 10), async (req, res) => {
    if (ctx.config.production || ctx.setupCode) throw new HttpError(404, 'Not found.');
    if (db.get('SELECT 1 FROM users') || db.get('SELECT 1 FROM jobs')) {
      throw new HttpError(409, 'This workspace already has data, so demo data was not added.');
    }
    await seed(ctx);
    const admin = db.get('SELECT * FROM users WHERE id = ?', DEMO_USERS[0].id)!;
    startSession(ctx, req, res, admin.id, false);
    res.status(201).json({ user: sessionUser(ctx, admin) });
  });

  router.post('/auth/logout', (req, res) => {
    if (req.user) db.run('DELETE FROM sessions WHERE id = ?', req.user.sessionId);
    clearSessionCookie(ctx, res);
    res.json({ ok: true });
  });

  // ---- Password reset and staff invitations (single-use links) ----------------
  router.post('/auth/forgot', limiter(ctx, 60, 10), (req, res) => {
    const body = parse(schema.emailBody, req.body);
    const user = db.get(`SELECT id FROM users WHERE email = ? AND status = 'active'`, body.email);
    if (user && !db.get('SELECT 1 FROM reset_requests WHERE user_id = ?', user.id)) {
      db.run('INSERT INTO reset_requests (user_id, requested_at) VALUES (?, ?)', user.id, ctx.now());
      ctx.notifyHr('Password reset requested', 'Someone asked for help signing in.', '/app/team');
    }
    res.json({ ok: true });
  });

  const findLink = (token: string): Row => {
    const link = db.get(
      'SELECT * FROM account_links WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?',
      sha256(token), ctx.now(),
    );
    if (!link) throw new HttpError(410, 'This link is invalid, expired or already used.');
    return link;
  };

  router.post('/auth/link', attempts, (req, res) => {
    const link = findLink(parse(schema.linkBody, req.body).token);
    res.json({ kind: link.kind, email: link.email, role: link.role });
  });

  router.post('/auth/redeem', attempts, async (req, res) => {
    const body = parse(schema.redeemBody, req.body);
    let link = findLink(body.token);
    const existing = link.user_id && db.get('SELECT * FROM users WHERE id = ?', link.user_id);
    const name = existing ? existing.name : body.name;
    if (name.length < 2) throw new HttpError(400, 'Enter your full name.', { name: 'Required.' });
    requireStrongPassword(body.password, link.email, name);
    const passwordHash = await hashPassword(body.password, ctx.config.scryptN);

    link = findLink(body.token); // Re-check: another request may have used it while hashing.
    db.tx(() => {
      db.run('UPDATE account_links SET used_at = ? WHERE id = ?', ctx.now(), link.id);
      if (link.kind === 'reset') {
        db.run('UPDATE users SET password_hash = ? WHERE id = ?', passwordHash, link.user_id);
        db.run('DELETE FROM sessions WHERE user_id = ?', link.user_id);
        db.run('DELETE FROM reset_requests WHERE user_id = ?', link.user_id);
      } else {
        if (db.get('SELECT 1 FROM users WHERE email = ?', link.email)) {
          throw new HttpError(409, 'An account with this email already exists.');
        }
        db.run(
          `INSERT INTO users (id, email, name, role, department, password_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          newId('usr'), link.email, name, link.role, link.department, passwordHash, ctx.now(),
        );
      }
      const role = existing ? existing.role : link.role;
      ctx.audit(req, {
        action: link.kind === 'reset' ? 'auth.password_reset' : 'auth.invite_accepted',
        actor: name, actorRole: role, ...anonymous(role),
      });
    });
    res.json({ ok: true, email: link.email });
  });

  // ---- Signed-in account management -------------------------------------------
  const account = Router();
  account.use(requireRole());

  account.patch('/profile', (req, res) => {
    const body = parse(schema.profileBody, req.body);
    db.run(
      'UPDATE users SET name = ?, phone = ?, university = ?, graduation_year = ? WHERE id = ?',
      body.name, body.phone, body.university, body.graduationYear, me(req).id,
    );
    res.json({ user: sessionUser(ctx, db.get('SELECT * FROM users WHERE id = ?', me(req).id)!) });
  });

  account.post('/password', attempts, async (req, res) => {
    const body = parse(schema.changePasswordBody, req.body);
    const user = await confirmPassword(ctx, req, body.current);
    if (body.next === body.current) throw new HttpError(400, 'Choose a password you are not already using.');
    requireStrongPassword(body.next, user.email, user.name);
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(body.next, ctx.config.scryptN), user.id);
    db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', user.id, me(req).sessionId);
    ctx.audit(req, { action: 'account.password_changed', ...anonymous(user.role) });
    res.json({ ok: true });
  });

  account.post('/2fa/setup', async (req, res) => {
    const user = db.get('SELECT * FROM users WHERE id = ?', me(req).id)!;
    if (user.totp_enabled) throw new HttpError(409, 'Two-factor authentication is already on.');
    const secret = newTotpSecret();
    db.run('UPDATE users SET totp_secret = ? WHERE id = ?', ctx.sealTotp(user.id, secret), user.id);
    const label = encodeURIComponent(`MeritGate:${user.email}`);
    const qr = await QRCode.toDataURL(`otpauth://totp/${label}?secret=${secret}&issuer=MeritGate`, {
      margin: 1, width: 200,
    });
    res.json({ secret, qr });
  });

  account.post('/2fa/enable', attempts, (req, res) => {
    const { code } = parse(schema.codeBody, req.body);
    const user = db.get('SELECT * FROM users WHERE id = ?', me(req).id)!;
    if (user.totp_enabled || !user.totp_secret) throw new HttpError(409, 'Start setup again.');
    const step = verifyTotp(ctx.openTotp(user.id, user.totp_secret), code, 0);
    if (step === null) throw new HttpError(400, 'That code is not valid. Check the time on your phone.');
    const recoveryCodes = newRecoveryCodes();
    db.tx(() => {
      db.run('UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE id = ?', step, user.id);
      db.run('DELETE FROM recovery_codes WHERE user_id = ?', user.id);
      for (const recovery of recoveryCodes) {
        db.run('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)', user.id, sha256(recovery));
      }
      ctx.audit(req, { action: 'account.2fa_enabled', ...anonymous(user.role) });
    });
    res.json({ recoveryCodes });
  });

  account.post('/2fa/disable', attempts, async (req, res) => {
    const user = await confirmPassword(ctx, req, parse(schema.passwordBody, req.body).password);
    db.tx(() => {
      db.run('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_last_step = 0 WHERE id = ?', user.id);
      db.run('DELETE FROM recovery_codes WHERE user_id = ?', user.id);
      ctx.audit(req, { action: 'account.2fa_disabled', ...anonymous(user.role) });
    });
    res.json({ ok: true });
  });

  account.get('/sessions', (req, res) => {
    const rows = db.all(
      'SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC',
      me(req).id, ctx.now(),
    );
    res.json({
      sessions: rows.map((row) => ({
        id: row.id,
        userAgent: row.user_agent,
        ip: row.ip,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        current: row.id === me(req).sessionId,
      })),
    });
  });

  account.delete('/sessions/:id', (req, res) => {
    db.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', req.params.id, me(req).id);
    res.json({ ok: true });
  });

  account.post('/sessions/revoke-others', (req, res) => {
    const removed = db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', me(req).id, me(req).sessionId);
    res.json({ removed });
  });

  account.get('/notifications', (req, res) => {
    const rows = db.all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 40', me(req).id,
    );
    res.json({
      notifications: rows.map((row) => ({
        id: row.id, title: row.title, body: row.body, link: row.link,
        createdAt: row.created_at, read: Boolean(row.read),
      })),
    });
  });

  account.post('/notifications/read', (req, res) => {
    db.run('UPDATE notifications SET read = 1 WHERE user_id = ?', me(req).id);
    res.json({ ok: true });
  });

  router.use('/account', account);
  return router;
}

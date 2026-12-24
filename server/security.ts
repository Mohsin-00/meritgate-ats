import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { z } from 'zod';
import { deviceName } from '../src/shared/device.ts';
import type { UserRole } from '../src/types/ats.ts';
import { HttpError, type Context } from './context.ts';
import { newId, newToken, sha256 } from './crypto.ts';

const HOUR = 3_600_000;
const SESSION_HOURS = 12;
const REMEMBER_DAYS = 30;
const REMEMBER_IDLE_DAYS = 7;
/** Skip a database write when the session was already marked active this recently. */
const TOUCH_INTERVAL_MS = 60_000;

const inFuture = (ms: number): string => new Date(Date.now() + ms).toISOString();

export const cookieName = (ctx: Context): string =>
  ctx.config.secureCookies ? '__Host-meritgate' : 'meritgate';

const DEVICE_DAYS = 365;

/** Tells people when their account is used from a browser it has not been used on before. */
function recogniseDevice(ctx: Context, req: Request, res: Response, userId: string): void {
  const name = `${cookieName(ctx)}-device`;
  const sent: unknown = req.cookies?.[name];
  const token = typeof sent === 'string' && /^[\w-]{20,100}$/.test(sent) ? sent : newToken();
  res.cookie(name, token, {
    httpOnly: true, sameSite: 'lax', secure: ctx.config.secureCookies, path: '/', maxAge: DEVICE_DAYS * 24 * HOUR,
  });
  const hash = sha256(`${userId}|${token}`);
  if (ctx.db.get('SELECT 1 FROM known_devices WHERE user_id = ? AND device_hash = ?', userId, hash)) return;
  const firstEver = !ctx.db.get('SELECT 1 FROM known_devices WHERE user_id = ?', userId);
  ctx.db.run('INSERT INTO known_devices (user_id, device_hash, first_seen_at) VALUES (?, ?, ?)', userId, hash, ctx.now());
  if (!firstEver) {
    ctx.notify(
      userId, 'New sign-in to your account',
      `${deviceName(req.get('user-agent') ?? '')}. If this was not you, change your password now.`, '/app/account',
    );
  }
}

export function startSession(
  ctx: Context, req: Request, res: Response, userId: string, remember: boolean,
): void {
  const token = newToken();
  const lifetime = remember ? REMEMBER_DAYS * 24 * HOUR : SESSION_HOURS * HOUR;
  const now = ctx.now();
  ctx.db.run('DELETE FROM sessions WHERE expires_at < ?', now);
  ctx.db.run(
    `INSERT INTO sessions (id, token_hash, user_id, remember, ip, user_agent, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId('ses'), sha256(token), userId, remember ? 1 : 0, req.ip ?? '',
    (req.get('user-agent') ?? '').slice(0, 300), now, now, inFuture(lifetime),
  );
  ctx.db.run('UPDATE users SET last_login_at = ? WHERE id = ?', now, userId);
  res.cookie(cookieName(ctx), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: ctx.config.secureCookies,
    path: '/',
    ...(remember ? { maxAge: lifetime } : {}),
  });
  recogniseDevice(ctx, req, res, userId);
}

export function clearSessionCookie(ctx: Context, res: Response): void {
  res.clearCookie(cookieName(ctx), {
    httpOnly: true, sameSite: 'lax', secure: ctx.config.secureCookies, path: '/',
  });
}

export function sessionLoader(ctx: Context): RequestHandler {
  return (req, _res, next) => {
    const token: unknown = req.cookies?.[cookieName(ctx)];
    if (typeof token === 'string' && token) {
      const row = ctx.db.get(
        `SELECT s.id AS session_id, s.remember, s.last_seen_at, s.expires_at,
                u.id, u.name, u.role, u.status
           FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
        sha256(token),
      );
      if (row) {
        const idleLimit = row.remember
          ? REMEMBER_IDLE_DAYS * 24 * HOUR
          : ctx.settings().sessionIdleMinutes * 60_000;
        const idleFor = Date.now() - Date.parse(row.last_seen_at);
        const expired = Date.parse(row.expires_at) < Date.now() || idleFor > idleLimit;
        if (expired || row.status !== 'active') {
          ctx.db.run('DELETE FROM sessions WHERE id = ?', row.session_id);
        } else {
          req.user = { id: row.id, name: row.name, role: row.role, sessionId: row.session_id };
          // Background polling must not keep an unattended session alive.
          if (idleFor > TOUCH_INTERVAL_MS && !req.get('x-background')) {
            ctx.db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', ctx.now(), row.session_id);
          }
        }
      }
    }
    next();
  };
}

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw new HttpError(401, 'Please sign in to continue.');
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      throw new HttpError(403, 'Your account does not have access to this.');
    }
    next();
  };
}

/** The signed-in user, for handlers mounted behind requireRole. */
export function me(req: Request) {
  if (!req.user) throw new HttpError(401, 'Please sign in to continue.');
  return req.user;
}

/**
 * CSRF defence on top of SameSite cookies: a custom header cannot be sent cross-site
 * without a CORS preflight, which this server never approves.
 */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (req.get('x-requested-with') !== 'meritgate') {
      throw new HttpError(403, 'Request blocked: missing security header.');
    }
    const origin = req.get('origin');
    if (origin && URL.parse(origin)?.host !== req.get('host')) {
      throw new HttpError(403, 'Request blocked: unexpected origin.');
    }
  }
  next();
}

export function limiter(ctx: Context, windowMinutes: number, limit: number): RequestHandler {
  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !ctx.config.rateLimits,
    message: { error: 'Too many requests. Please wait a few minutes and try again.' },
  });
}

/** Validates the JSON body and returns it typed; unknown keys are dropped. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join('.') || 'form'] ??= issue.message;
  }
  throw new HttpError(400, Object.values(fields)[0] ?? 'Invalid input.', fields);
}

// ---- Sign-in throttling -----------------------------------------------------
const FAILURE_WINDOW_MIN = 15;

/** Per person-and-address first, with a higher cap per account against distributed guessing. */
const throttleKeys = (req: Request, email: string): [string, number][] => [
  [`pair:${sha256(`${req.ip}|${email.toLowerCase()}`)}`, 5],
  [`account:${sha256(email.toLowerCase())}`, 30],
];

export function assertNotThrottled(ctx: Context, req: Request, email: string): void {
  for (const [key, max] of throttleKeys(req, email)) {
    const row = ctx.db.get('SELECT * FROM login_failures WHERE key = ?', key);
    if (row && row.count >= max && row.window_ends_at > ctx.now()) {
      const minutes = Math.max(1, Math.ceil((Date.parse(row.window_ends_at) - Date.now()) / 60_000));
      throw new HttpError(429, `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
    }
  }
}

export function recordFailure(ctx: Context, req: Request, email: string): void {
  const now = ctx.now();
  ctx.db.run('DELETE FROM login_failures WHERE window_ends_at < ?', now);
  for (const [key] of throttleKeys(req, email)) {
    ctx.db.run(
      `INSERT INTO login_failures (key, count, window_ends_at) VALUES (?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET count = count + 1, window_ends_at = excluded.window_ends_at`,
      key, inFuture(FAILURE_WINDOW_MIN * 60_000),
    );
  }
}

export function clearFailures(ctx: Context, req: Request, email: string): void {
  for (const [key] of throttleKeys(req, email)) {
    ctx.db.run('DELETE FROM login_failures WHERE key = ?', key);
  }
}

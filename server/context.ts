import type { Request } from 'express';
import type { UserRole } from '../src/types/ats.ts';
import type { Config } from './config.ts';
import { randomBytes } from 'node:crypto';
import { deriveKey, hmac, newId, seal, unseal } from './crypto.ts';
import { Db, type Row } from './db.ts';

export class HttpError extends Error {
  readonly status: number;
  readonly fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export interface Settings {
  companyName: string;
  sessionIdleMinutes: number;
  piiPolicy: 'calibration' | 'any';
  retentionDays: number;
  registrationOpen: boolean;
  minScorecards: number;
  announcement: string;
  announcementAudience: 'everyone' | 'staff' | 'candidates';
}

export const DEFAULT_SETTINGS: Settings = {
  companyName: 'MeritGate',
  sessionIdleMinutes: 30,
  piiPolicy: 'calibration',
  retentionDays: 0,
  registrationOpen: true,
  minScorecards: 1,
  announcement: '',
  announcementAudience: 'everyone',
};

export interface AuthUser {
  id: string;
  name: string;
  role: UserRole;
  sessionId: string;
}

export interface AuditEntry {
  action: string;
  target?: string;
  detail?: string;
  /** Overrides who is recorded; used to keep applicants anonymous in the log. */
  actor?: string;
  actorRole?: string;
}

const isoNow = (): string => new Date().toISOString();

export class Context {
  readonly db: Db;
  readonly config: Config;
  private readonly piiKey: Buffer;
  private readonly totpKey: Buffer;
  private readonly auditKey: Buffer;
  /**
   * Proves that whoever creates the first HR admin can read the server's log. Not needed
   * when only this computer can reach the server.
   */
  readonly setupCode: string | null;

  constructor(config: Config) {
    this.config = config;
    this.db = new Db(config.dbPath);
    this.piiKey = deriveKey(config.masterKey, 'pii');
    this.totpKey = deriveKey(config.masterKey, 'totp');
    this.auditKey = deriveKey(config.masterKey, 'audit');
    const localOnly = !config.production && ['127.0.0.1', 'localhost', '::1'].includes(config.host);
    this.setupCode = localOnly ? null : randomBytes(6).toString('hex').toUpperCase();
  }

  now = isoNow;

  // ---- Settings -------------------------------------------------------------
  settings(): Settings {
    const row = this.db.get(`SELECT value FROM settings WHERE key = 'workspace'`);
    return { ...DEFAULT_SETTINGS, ...(row ? (JSON.parse(row.value) as Partial<Settings>) : {}) };
  }

  saveSettings(next: Settings): void {
    this.setValue('workspace', JSON.stringify(next));
  }

  getValue(key: string): string | undefined {
    return this.db.get('SELECT value FROM settings WHERE key = ?', key)?.value;
  }

  setValue(key: string, value: string): void {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  }

  hasAdmin = (): boolean => Boolean(this.db.get(`SELECT 1 FROM users WHERE role = 'hr_admin'`));

  // ---- Encrypted fields -----------------------------------------------------
  savePii(applicationId: string, identity: unknown): void {
    this.db.run(
      'INSERT INTO application_pii (application_id, sealed) VALUES (?, ?)',
      applicationId,
      seal(this.piiKey, JSON.stringify(identity), applicationId),
    );
  }

  readPii<T>(applicationId: string): T | null {
    const row = this.db.get(
      'SELECT sealed FROM application_pii WHERE application_id = ?',
      applicationId,
    );
    return row ? (JSON.parse(unseal(this.piiKey, row.sealed, applicationId)) as T) : null;
  }

  sealTotp = (userId: string, secret: string): string => seal(this.totpKey, secret, userId);
  openTotp = (userId: string, sealed: string): string => unseal(this.totpKey, sealed, userId);

  // ---- Audit log ------------------------------------------------------------
  /**
   * Each row's HMAC covers the previous row's hash, so editing or deleting history breaks
   * the chain. The signed head additionally exposes rows cut off the end.
   */
  audit(req: Request | null, entry: AuditEntry): void {
    const user = req?.user;
    const last = this.db.get('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1');
    const row = {
      at: isoNow(),
      actor: entry.actor ?? user?.name ?? 'System',
      actor_role: entry.actorRole ?? user?.role ?? 'system',
      action: entry.action,
      target: entry.target ?? '',
      detail: (entry.detail ?? '').slice(0, 500),
      ip: req?.ip ?? '',
    };
    const hash = this.auditHash(last?.hash ?? '', row);
    this.db.run(
      `INSERT INTO audit_log (at, actor, actor_role, action, target, detail, ip, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      row.at, row.actor, row.actor_role, row.action, row.target, row.detail, row.ip, hash,
    );
    this.setValue('audit_head', hmac(this.auditKey, `head|${hash}`));
  }

  verifyAudit(): { ok: boolean; entries: number; brokenAt: number | null } {
    let previous = '';
    let entries = 0;
    for (const row of this.db.all('SELECT * FROM audit_log ORDER BY id')) {
      if (row.hash !== this.auditHash(previous, row)) {
        return { ok: false, entries, brokenAt: row.id };
      }
      previous = row.hash;
      entries += 1;
    }
    const head = this.getValue('audit_head');
    const headOk = entries === 0 ? !head : head === hmac(this.auditKey, `head|${previous}`);
    return { ok: headOk, entries, brokenAt: headOk ? null : entries + 1 };
  }

  private auditHash(previous: string, row: Row): string {
    return hmac(
      this.auditKey,
      JSON.stringify([
        previous, row.at, row.actor, row.actor_role, row.action, row.target, row.detail, row.ip,
      ]),
    );
  }

  // ---- Notifications --------------------------------------------------------
  notify(userId: string | null, title: string, body: string, link: string): void {
    if (!userId) return;
    this.db.run(
      `INSERT INTO notifications (id, user_id, title, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      newId('ntf'), userId, title, body, link, isoNow(),
    );
  }

  notifyHr(title: string, body: string, link: string, exceptUserId?: string): void {
    const admins = this.db.all(
      `SELECT id FROM users WHERE role = 'hr_admin' AND status = 'active'`,
    );
    for (const admin of admins) {
      if (admin.id !== exceptUserId) this.notify(admin.id, title, body, link);
    }
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

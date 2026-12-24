import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('hr_admin','panelist','candidate')),
    department TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    university TEXT NOT NULL DEFAULT '',
    graduation_year TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
    totp_secret TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_last_step INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_login_at TEXT
  ) STRICT;

  CREATE TABLE recovery_codes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    PRIMARY KEY (user_id, code_hash)
  ) STRICT;

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    remember INTEGER NOT NULL DEFAULT 0,
    ip TEXT NOT NULL,
    user_agent TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE login_challenges (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    remember INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE login_failures (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    window_ends_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE account_links (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('invite','reset')),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE,
    role TEXT,
    department TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  ) STRICT;

  CREATE TABLE reset_requests (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    requested_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    department TEXT NOT NULL,
    location TEXT NOT NULL,
    employment_type TEXT NOT NULL,
    compensation TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft','open','closed')),
    openings INTEGER NOT NULL DEFAULT 1,
    min_years INTEGER NOT NULL DEFAULT 0,
    closes_at TEXT,
    duties TEXT NOT NULL,
    skills TEXT NOT NULL,
    education TEXT NOT NULL,
    questions TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE applications (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES jobs(id),
    applicant_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    blind_code TEXT NOT NULL UNIQUE,
    years INTEGER NOT NULL,
    skills TEXT NOT NULL,
    education TEXT NOT NULL,
    work_summary TEXT NOT NULL,
    answers TEXT NOT NULL,
    match_score INTEGER NOT NULL,
    stage TEXT NOT NULL,
    source TEXT NOT NULL,
    starred INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '[]',
    decision_note TEXT NOT NULL DEFAULT '',
    decided_by TEXT NOT NULL DEFAULT '',
    feedback TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    stage_changed_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX applications_job ON applications(job_id);
  CREATE UNIQUE INDEX one_active_application ON applications(job_id, applicant_id)
    WHERE applicant_id IS NOT NULL AND stage <> 'withdrawn';

  CREATE TABLE application_pii (
    application_id TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
    sealed TEXT NOT NULL
  ) STRICT;

  CREATE TABLE stage_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    from_stage TEXT,
    to_stage TEXT NOT NULL,
    actor TEXT NOT NULL,
    note TEXT NOT NULL,
    at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX stage_events_app ON stage_events(application_id);

  CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX notes_app ON notes(application_id);

  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    from_role TEXT NOT NULL CHECK (from_role IN ('candidate','hr')),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX messages_app ON messages(application_id);

  CREATE TABLE scorecards (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    panelist_id TEXT NOT NULL,
    panelist_name TEXT NOT NULL,
    panelist_role TEXT NOT NULL,
    ratings TEXT NOT NULL,
    average REAL NOT NULL,
    recommendation TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    UNIQUE (application_id, panelist_id)
  ) STRICT;

  CREATE TABLE interviews (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    starts_at TEXT NOT NULL,
    duration_min INTEGER NOT NULL,
    mode TEXT NOT NULL,
    location TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('scheduled','cancelled')),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX interviews_app ON interviews(application_id);

  CREATE TABLE interview_panelists (
    interview_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (interview_id, user_id)
  ) STRICT;

  CREATE TABLE offers (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    salary TEXT NOT NULL,
    start_date TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    responded_at TEXT
  ) STRICT;
  CREATE UNIQUE INDEX one_pending_offer ON offers(application_id) WHERE status = 'pending';

  CREATE TABLE notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    link TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX notifications_user ON notifications(user_id, created_at);

  CREATE TABLE saved_jobs (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, job_id)
  ) STRICT;

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    detail TEXT NOT NULL,
    ip TEXT NOT NULL,
    hash TEXT NOT NULL
  ) STRICT;

  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `,
  `
  -- People asking for a staff account. They cannot sign in until an HR admin approves.
  CREATE TABLE access_requests (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('hr_admin','panelist')),
    department TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE known_devices (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_hash TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    PRIMARY KEY (user_id, device_hash)
  ) STRICT;

  CREATE TABLE message_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  INSERT INTO message_templates (id, name, body, created_at) VALUES
    ('tpl_interview', 'Before the interview', 'Thank you for applying for {role} at {company}. Your interview uses the same questions for every candidate, so please bring one or two concrete examples of your work. You can confirm the time or ask for another one in your portal.', '2026-01-01T00:00:00.000Z'),
    ('tpl_waiting', 'Still deciding', 'Thank you for your patience. We are still comparing the evidence for {role} and will update you in your portal as soon as a decision is made.', '2026-01-01T00:00:00.000Z'),
    ('tpl_details', 'Ask for more detail', 'We would like to understand your experience for {role} better. Could you share one example of a project you delivered, what you did yourself, and what the result was?', '2026-01-01T00:00:00.000Z');

  CREATE TABLE job_alerts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    keywords TEXT NOT NULL,
    department TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE onboarding_tasks (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position INTEGER NOT NULL,
    done_at TEXT,
    done_by TEXT NOT NULL DEFAULT ''
  ) STRICT;
  CREATE INDEX onboarding_app ON onboarding_tasks(application_id);

  CREATE TABLE experience_surveys (
    application_id TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  ALTER TABLE interviews ADD COLUMN candidate_response TEXT NOT NULL DEFAULT 'pending'
    CHECK (candidate_response IN ('pending','confirmed','reschedule'));
  ALTER TABLE interviews ADD COLUMN candidate_note TEXT NOT NULL DEFAULT '';
  ALTER TABLE interviews ADD COLUMN reminded_at TEXT;
  `,
];

export type Row = Record<string, any>;

export class Db {
  readonly raw: DatabaseSync;

  constructor(file: string) {
    this.raw = new DatabaseSync(file);
    this.raw.exec(
      'PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;',
    );
    const version = Number(this.get('PRAGMA user_version')?.user_version ?? 0);
    for (let next = version; next < MIGRATIONS.length; next += 1) {
      this.tx(() => {
        this.raw.exec(MIGRATIONS[next]);
        this.raw.exec(`PRAGMA user_version = ${next + 1}`);
      });
    }
  }

  get(sql: string, ...params: SQLInputValue[]): Row | undefined {
    return this.raw.prepare(sql).get(...params) as Row | undefined;
  }

  all(sql: string, ...params: SQLInputValue[]): Row[] {
    return this.raw.prepare(sql).all(...params) as Row[];
  }

  run(sql: string, ...params: SQLInputValue[]): number {
    return Number(this.raw.prepare(sql).run(...params).changes);
  }

  /** node:sqlite is synchronous, so nothing else can interleave with `work`. */
  tx<T>(work: () => T): T {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.raw.exec('COMMIT');
      return result;
    } catch (err) {
      this.raw.exec('ROLLBACK');
      throw err;
    }
  }

  close(): void {
    this.raw.close();
  }
}

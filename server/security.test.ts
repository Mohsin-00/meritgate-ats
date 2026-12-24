import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, test } from 'node:test';
import { currentTotpStep, totpCode } from './crypto.ts';
import { applicationInput, jobInput, PASSWORD, startTestServer, type Client } from './testing.ts';

let app: Awaited<ReturnType<typeof startTestServer>>;
let hr: Client;
before(async () => {
  app = await startTestServer();
  hr = await app.signIn('hr', 'hr_admin');
});
after(() => app.stop());

test('registration always creates a candidate, whatever role is requested', async () => {
  const guest = app.guest();
  const reply = await guest.post('/auth/register', {
    name: 'Eve Adams', email: 'eve@example.test', password: PASSWORD, role: 'hr_admin',
  });
  assert.equal(reply.status, 201);
  assert.equal(reply.body.user.role, 'candidate');
  assert.equal((await guest.get('/admin/users')).status, 403);
});

test('weak passwords are refused by the server', async () => {
  for (const password of ['short1A', 'alllowercase1', 'Password12345', 'Eveningstar1']) {
    const reply = await app.guest().post('/auth/register', { name: 'Eveningstar X', email: 'w@example.test', password });
    assert.equal(reply.status, 400, password);
  }
});

test('passwords and session tokens are never stored in the clear', () => {
  const user = app.ctx.db.get(`SELECT password_hash FROM users WHERE id = 'hr'`)!;
  assert.match(user.password_hash, /^scrypt\$/);
  const token = hr.cookie.split('=')[1];
  assert.equal(app.ctx.db.get('SELECT 1 FROM sessions WHERE token_hash = ?', token), undefined);
});

test('session cookie is HttpOnly and SameSite', async () => {
  await app.addUser('cookie', 'candidate');
  const reply = await app.guest().post('/auth/login', { email: 'cookie@example.test', password: PASSWORD });
  assert.match(reply.headers.get('set-cookie')!, /HttpOnly/i);
  assert.match(reply.headers.get('set-cookie')!, /SameSite=Lax/i);
});

test('unknown email and wrong password give the same answer', async () => {
  const wrong = await app.guest().post('/auth/login', { email: 'hr@example.test', password: 'nope' });
  const unknown = await app.guest().post('/auth/login', { email: 'ghost@example.test', password: 'nope' });
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
});

test('repeated failures lock sign-in even with the right password', async () => {
  await app.addUser('locked', 'candidate');
  const guest = app.guest();
  for (let i = 0; i < 5; i += 1) await guest.post('/auth/login', { email: 'locked@example.test', password: 'bad' });
  assert.equal((await guest.post('/auth/login', { email: 'locked@example.test', password: PASSWORD })).status, 429);
});

test('state changes without the anti-CSRF header or from another origin are blocked', async () => {
  assert.equal((await hr.send('POST', '/jobs', jobInput(), { 'X-Requested-With': '' })).status, 403);
  assert.equal((await hr.send('POST', '/jobs', jobInput(), { Origin: 'https://evil.example' })).status, 403);
});

test('every private endpoint refuses anonymous visitors', async () => {
  const guest = app.guest();
  for (const url of ['/jobs', '/applications', '/interviews', '/panelists', '/search?q=ab', '/admin/users', '/admin/audit',
    '/admin/settings', '/admin/analytics', '/account/sessions', '/account/export', '/applications/export.csv', '/saved-jobs']) {
    assert.equal((await guest.get(url)).status, 401, url);
  }
});

test('panelists and candidates cannot reach HR endpoints', async () => {
  const panelist = await app.signIn('panel0', 'panelist');
  const candidate = await app.signIn('cand0', 'candidate');
  for (const client of [panelist, candidate]) {
    for (const url of ['/jobs', '/admin/users', '/admin/audit', '/admin/settings', '/applications/export.csv', '/search?q=ab']) {
      assert.equal((await client.get(url)).status, 403, url);
    }
    assert.equal((await client.post('/jobs', jobInput())).status, 403);
  }
});

test('identity is encrypted at rest and scrubbed from reviewer-visible text', async () => {
  const jobId = (await hr.post('/jobs', jobInput())).body.job.id;
  const candidate = await app.signIn('ayesha', 'candidate');
  const { body } = await candidate.post('/applications', applicationInput(jobId));
  const detail = JSON.stringify((await hr.get(`/applications/${body.id}`)).body);
  assert.doesNotMatch(detail, /Ayesha|Noor|home\.test|1234567|Example University|2021/);
  const sealed = app.ctx.db.get('SELECT sealed FROM application_pii WHERE application_id = ?', body.id)!.sealed;
  assert.doesNotMatch(Buffer.from(sealed, 'base64').toString('latin1'), /Ayesha/);

  // Not reviewable yet, so HR cannot unblind either.
  assert.equal((await hr.post(`/applications/${body.id}/reveal`, { reason: 'Curious about this person' })).status, 403);
  // The log says what happened without naming the applicant.
  const audit = JSON.stringify((await hr.get('/admin/audit')).body);
  assert.doesNotMatch(audit, /Ayesha|Name ayesha/);
});

test('candidates cannot open each other’s applications', async () => {
  const jobId = (await hr.post('/jobs', jobInput())).body.job.id;
  const owner = await app.signIn('owner', 'candidate');
  const other = await app.signIn('other', 'candidate');
  const { id } = (await owner.post('/applications', applicationInput(jobId))).body;
  assert.equal((await owner.get(`/applications/${id}`)).status, 200);
  assert.equal((await other.get(`/applications/${id}`)).status, 404);
  assert.equal((await other.post(`/applications/${id}/withdraw`)).status, 404);
  assert.equal((await other.post(`/applications/${id}/messages`, { body: 'hello' })).status, 404);
});

test('the public job feed never exposes the interview script', async () => {
  await hr.post('/jobs', jobInput());
  const feed = JSON.stringify((await app.guest().get('/public/jobs')).body);
  assert.doesNotMatch(feed, /Tell us about|Great answer|interviewQuestions/);
});

test('two-factor sign-in: codes work once, recovery codes work once', async () => {
  const client = await app.signIn('mfa', 'panelist');
  const { secret } = (await client.post('/account/2fa/setup')).body;
  const step = currentTotpStep();
  const enabled = await client.post('/account/2fa/enable', { code: totpCode(secret, step) });
  assert.equal(enabled.body.recoveryCodes.length, 8);

  const signIn = async (code: string) => {
    const guest = app.guest();
    const first = await guest.post('/auth/login', { email: 'mfa@example.test', password: PASSWORD });
    assert.equal(first.body.twoFactor, true);
    assert.equal(guest.cookie, '', 'no session before the second factor');
    return (await guest.post('/auth/2fa', { challenge: first.body.challenge, code })).status;
  };
  assert.equal(await signIn(totpCode(secret, step)), 401, 'a used code is a replay');
  assert.equal(await signIn(totpCode(secret, step + 1)), 200);
  assert.equal(await signIn(enabled.body.recoveryCodes[0]), 200);
  assert.equal(await signIn(enabled.body.recoveryCodes[0]), 401);
});

test('invitation links work once and expire', async () => {
  const link = (await hr.post('/admin/invites', { email: 'new@example.test', role: 'panelist', department: 'QA' })).body;
  const token = link.path.split('#')[1];
  const redeem = () => app.guest().post('/auth/redeem', { token, name: 'New Person', password: PASSWORD });
  assert.equal((await redeem()).status, 200);
  assert.equal((await redeem()).status, 410);

  const second = (await hr.post('/admin/invites', { email: 'late@example.test', role: 'panelist', department: 'QA' })).body;
  app.ctx.db.run(`UPDATE account_links SET expires_at = '2020-01-01' WHERE email = 'late@example.test'`);
  const late = await app.guest().post('/auth/link', { token: second.path.split('#')[1] });
  assert.equal(late.status, 410);
});

test('password reset signs out every existing session', async () => {
  const victim = await app.signIn('victim', 'panelist');
  const link = (await hr.post('/admin/users/victim/reset-link')).body;
  const next = 'Another-Strong-77';
  assert.equal((await app.guest().post('/auth/redeem', { token: link.path.split('#')[1], password: next })).status, 200);
  assert.equal((await victim.get('/account/sessions')).status, 401);
  assert.equal((await app.guest().post('/auth/login', { email: 'victim@example.test', password: next })).status, 200);
});

test('disabling a user ends their access immediately', async () => {
  const user = await app.signIn('leaver', 'panelist');
  assert.equal((await hr.send('PATCH', '/admin/users/leaver', { status: 'disabled' })).status, 200);
  assert.equal((await user.get('/applications')).status, 401);
  assert.equal((await app.guest().post('/auth/login', { email: 'leaver@example.test', password: PASSWORD })).status, 403);
});

test('admins cannot lock themselves out, and only people who never applied can become staff', async () => {
  assert.equal((await hr.send('PATCH', '/admin/users/hr', { role: 'panelist' })).status, 409);
  const applicant = await app.signIn('plain', 'candidate');
  const { job } = (await hr.post('/jobs', jobInput())).body;
  await applicant.post('/applications', applicationInput(job.id));
  assert.equal((await hr.send('PATCH', '/admin/users/plain', { role: 'hr_admin' })).status, 409, 'could read their own evaluation');
  const newcomer = await app.signIn('newcomer', 'candidate');
  assert.equal((await hr.send('PATCH', '/admin/users/newcomer', { role: 'panelist' })).status, 200);
  assert.equal((await newcomer.get('/applications')).status, 401, 'must sign in again with the new role');
});

test('idle sessions expire', async () => {
  const user = await app.signIn('idle', 'panelist');
  app.ctx.db.run(`UPDATE sessions SET last_seen_at = ? WHERE user_id = 'idle'`, new Date(Date.now() - 31 * 60_000).toISOString());
  assert.equal((await user.get('/applications')).status, 401);
});

test('editing or deleting audit history is detected', async () => {
  assert.equal((await hr.get('/admin/audit/verify')).body.ok, true);
  const { db } = app.ctx;
  const row = db.get('SELECT * FROM audit_log ORDER BY id LIMIT 1 OFFSET 2')!;
  db.run('UPDATE audit_log SET actor = ? WHERE id = ?', 'Someone else', row.id);
  assert.deepEqual((await hr.get('/admin/audit/verify')).body.brokenAt, row.id);
  db.run('UPDATE audit_log SET actor = ? WHERE id = ?', row.actor, row.id);
  assert.equal(app.ctx.verifyAudit().ok, true);
  const last = db.get('SELECT * FROM audit_log ORDER BY id DESC LIMIT 1')!;
  db.run('DELETE FROM audit_log WHERE id = ?', last.id);
  assert.equal(app.ctx.verifyAudit().ok, false, 'removing the newest entry is noticed too');
  db.run(
    'INSERT INTO audit_log (id, at, actor, actor_role, action, target, detail, ip, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    last.id, last.at, last.actor, last.actor_role, last.action, last.target, last.detail, last.ip, last.hash,
  );
});

test('backup needs the password and leaves no copy behind', async () => {
  assert.equal((await hr.post('/admin/backup', { password: 'wrong' })).status, 400);
  const backup = await hr.post('/admin/backup', { password: PASSWORD });
  assert.equal(backup.status, 200);
  assert.match(String(backup.body), /^SQLite format 3/);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(fs.readdirSync(app.ctx.config.dataDir).filter((f) => f.startsWith('backup-')), []);
});

test('CSV exports neutralise spreadsheet formulas', async () => {
  const jobId = (await hr.post('/jobs', jobInput({ title: '=HYPERLINK("http://evil")' }))).body.job.id;
  const candidate = await app.signIn('formula', 'candidate');
  await candidate.post('/applications', applicationInput(jobId));
  const { body } = await hr.get('/applications/export.csv');
  assert.match(body, /"'=HYPERLINK\(""http:\/\/evil""\)"/);
});

test('malformed and oversized requests fail cleanly', async () => {
  assert.equal((await hr.post('/applications', { jobId: { $ne: 1 } })).status, 400);
  assert.equal((await hr.post('/jobs', { ...jobInput(), title: 'x'.repeat(200_000) })).status, 413);
  const injection = await hr.get(`/search?q=${encodeURIComponent(`' OR 1=1 --`)}`);
  assert.deepEqual(injection.body, { candidates: [], jobs: [] });
});

test('deleting an account erases identity but keeps the anonymous record', async () => {
  const jobId = (await hr.post('/jobs', jobInput())).body.job.id;
  const candidate = await app.signIn('gone', 'candidate');
  const { id } = (await candidate.post('/applications', applicationInput(jobId))).body;
  assert.match(JSON.stringify((await candidate.get('/account/export')).body), /Ayesha Noor/);
  assert.equal((await candidate.post('/account/delete', { password: PASSWORD })).status, 200);
  assert.equal(app.ctx.db.get('SELECT 1 FROM application_pii WHERE application_id = ?', id), undefined);
  assert.equal(app.ctx.db.get(`SELECT 1 FROM users WHERE id = 'gone'`), undefined);
  const kept = (await hr.get(`/applications/${id}`)).body;
  assert.equal(kept.application.stage, 'withdrawn');
  assert.equal(kept.identityStatus, 'erased');
});

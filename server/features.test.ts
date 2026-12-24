import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { sendReminders } from './routes/interviews.ts';
import { DEMO_PASSWORD, DEMO_USERS } from './seed.ts';
import { applicationInput, jobInput, PASSWORD, startTestServer, type Client } from './testing.ts';

let app: Awaited<ReturnType<typeof startTestServer>>;
let hr: Client;
let anna: Client;
let count = 0;
before(async () => {
  app = await startTestServer();
  hr = await app.signIn('hr', 'hr_admin');
  anna = await app.signIn('anna', 'panelist');
});
after(() => app.stop());

const HOUR = 3_600_000;
const inHours = (hours: number): string => new Date(Date.now() + hours * HOUR).toISOString();
const interview = (startsAt: string, panelistIds = ['anna']) => ({
  startsAt, durationMin: 30, mode: 'video', location: 'https://meet.example.test/x', panelistIds,
});
const titles = async (client: Client): Promise<string[]> =>
  (await client.get('/account/notifications')).body.notifications.map((n: { title: string }) => n.title);

async function applicant(jobOverrides = {}) {
  const { job } = (await hr.post('/jobs', jobInput(jobOverrides))).body;
  count += 1;
  const client = await app.signIn(`person${count}`, 'candidate');
  const { id } = (await client.post('/applications', applicationInput(job.id))).body;
  return { client, id, jobId: job.id };
}
async function atInterview() {
  const person = await applicant();
  await hr.post(`/applications/${person.id}/stage`, { stage: 'interview_panel' });
  return person;
}

const owner = { companyName: 'Acme', name: 'First Owner', email: 'owner@acme.test', password: PASSWORD };

test('the first HR admin is created in the browser, once', async () => {
  const fresh = await startTestServer();
  try {
    const guest = fresh.guest();
    const meta = (await guest.get('/public/meta')).body;
    assert.deepEqual([meta.needsSetup, meta.setupCodeRequired, meta.canLoadDemo], [true, false, true]);
    assert.equal((await guest.post('/auth/setup', { ...owner, password: 'short' })).status, 400);
    const reply = await guest.post('/auth/setup', owner);
    assert.equal(reply.status, 201);
    assert.equal(reply.body.user.role, 'hr_admin');
    assert.equal((await guest.get('/admin/settings')).body.settings.companyName, 'Acme', 'signed in straight away');
    assert.equal((await fresh.guest().post('/auth/setup', { ...owner, email: 'second@acme.test' })).status, 409);
    assert.equal((await fresh.guest().post('/auth/demo')).status, 409, 'demo data never mixes with real data');
    assert.equal((await fresh.guest().get('/public/meta')).body.needsSetup, false);
  } finally {
    await fresh.stop();
  }
});

test('two people setting up at the same moment cannot both become HR', async () => {
  const fresh = await startTestServer();
  try {
    const replies = await Promise.all(['a', 'b', 'c'].map((n) => fresh.guest().post('/auth/setup', { ...owner, email: `${n}@acme.test` })));
    assert.deepEqual(replies.map((r) => r.status).sort(), [201, 409, 409]);
  } finally {
    await fresh.stop();
  }
});

test('a server others can reach needs the setup code from its log', async () => {
  const open = await startTestServer({ production: true });
  try {
    assert.equal((await open.guest().get('/public/meta')).body.setupCodeRequired, true);
    assert.equal((await open.guest().post('/auth/setup', owner)).status, 403);
    assert.equal((await open.guest().post('/auth/setup', { ...owner, code: 'ABCDEF123456' })).status, 403);
    assert.equal((await open.guest().post('/auth/demo')).status, 404);
    assert.equal((await open.guest().post('/auth/setup', { ...owner, code: open.ctx.setupCode!.toLowerCase() })).status, 201);
  } finally {
    await open.stop();
  }
});

test('demo data can be loaded from the sign-in page and opens as HR', async () => {
  const fresh = await startTestServer();
  try {
    const guest = fresh.guest();
    assert.equal((await guest.post('/auth/demo')).body.user.role, 'hr_admin');
    assert.equal((await guest.get('/admin/users')).status, 200, 'signed in straight away');
    assert.doesNotMatch(JSON.stringify((await fresh.guest().get('/public/meta')).body), /meritgate\.test|assword/, 'accounts are not published');
    for (const { email, role } of DEMO_USERS) {
      const reply = await fresh.guest().post('/auth/login', { email, password: DEMO_PASSWORD });
      assert.equal(reply.body.user?.role, role, `${email} opens the right workspace`);
    }
  } finally {
    await fresh.stop();
  }
});

const register = async (email: string, extra = {}) => {
  const client = app.guest();
  const reply = await client.post('/auth/register', { name: 'Nida Khan', email, password: PASSWORD, ...extra });
  return { client, reply };
};
const requestOf = async (userId: string) =>
  (await hr.get('/admin/users')).body.requests.find((r: { userId: string }) => r.userId === userId);

test('staff register on the same form, and HR approves and picks the role', async () => {
  const { client, reply } = await register('nida@acme.test', { staffDepartment: 'Data', role: 'hr_admin' });
  assert.equal(reply.status, 201);
  const { id, role, staffRequestPending } = reply.body.user;
  assert.deepEqual([role, staffRequestPending], ['candidate', true], 'registering never grants staff access');
  assert.equal((await client.get('/admin/users')).status, 403);
  assert.ok((await titles(hr)).includes('Staff access requested'));
  assert.equal((await requestOf(id)).department, 'Data');

  const { job } = (await hr.post('/jobs', jobInput())).body;
  assert.equal((await client.post('/applications', applicationInput(job.id))).status, 409, 'applying would block approval');
  assert.equal((await anna.send('PATCH', `/admin/users/${id}`, { role: 'panelist' })).status, 403);
  assert.equal((await hr.send('PATCH', `/admin/users/${id}`, { role: 'panelist', department: 'Data' })).status, 200);
  assert.equal(await requestOf(id), undefined, 'the request is settled');
  const login = await app.guest().post('/auth/login', { email: 'nida@acme.test', password: PASSWORD });
  assert.deepEqual([login.body.user.role, login.body.user.staffRequestPending], ['panelist', false], 'same password, new workspace');
});

test('a declined request leaves a normal account, and deleting an account removes its request', async () => {
  const declined = await register('declined@acme.test', { staffDepartment: 'Data' });
  await hr.send('DELETE', `/admin/access-requests/${(await requestOf(declined.reply.body.user.id)).id}`);
  assert.equal((await declined.client.get('/auth/me')).body.user.staffRequestPending, false);
  assert.ok((await titles(declined.client)).includes('Staff access was not approved'));

  const gone = await register('gone@acme.test', { staffDepartment: 'Data' });
  assert.equal((await gone.client.post('/account/delete', { password: PASSWORD })).status, 200);
  assert.equal(app.ctx.db.get('SELECT 1 FROM access_requests WHERE email = ?', 'gone@acme.test'), undefined);
});

test('a sign-in from a new browser is reported, a known one is not', async () => {
  await app.addUser('dev', 'panelist');
  const login = { email: 'dev@example.test', password: PASSWORD };
  const first = app.guest();
  const reply = await first.post('/auth/login', login);
  const device = reply.headers.getSetCookie().find((c) => c.includes('-device='))!.split(';')[0];
  assert.deepEqual(await titles(first), [], 'nothing to compare with yet');
  await app.guest().send('POST', '/auth/login', login, { Cookie: device });
  assert.deepEqual(await titles(first), []);
  await app.guest().post('/auth/login', login);
  assert.deepEqual(await titles(first), ['New sign-in to your account']);
});

test('candidates confirm an interview or ask for another time', async () => {
  const { client, id } = await atInterview();
  const { id: interviewId } = (await hr.post(`/applications/${id}/interviews`, interview(inHours(72)))).body;
  const answer = (body: object) => client.post(`/interviews/${interviewId}/response`, body);
  assert.equal((await answer({ response: 'reschedule' })).status, 400, 'needs a suggestion');
  assert.equal((await answer({ response: 'reschedule', note: 'Ayesha Noor here, Monday suits me' })).status, 200);
  const seen = (await hr.get(`/applications/${id}`)).body.interviews[0];
  assert.equal(seen.candidateResponse, 'reschedule');
  assert.doesNotMatch(seen.candidateNote, /Ayesha/, 'stays blind');
  assert.equal((await anna.get(`/applications/${id}`)).body.interviews[0].candidateNote, '');
  await hr.send('PUT', `/interviews/${interviewId}`, interview(inHours(96)));
  assert.equal((await hr.get(`/applications/${id}`)).body.interviews[0].candidateResponse, 'pending', 'a new time needs a new answer');
  assert.equal((await answer({ response: 'confirmed' })).status, 200);
  assert.equal((await anna.post(`/interviews/${interviewId}/response`, { response: 'confirmed' })).status, 403);
});

test('people taken off a panel are told, and reminders go out once', async () => {
  const zoe = await app.signIn('zoe', 'panelist');
  const { client, id } = await atInterview();
  const { id: interviewId } = (await hr.post(`/applications/${id}/interviews`, interview(inHours(200), ['zoe']))).body;
  await hr.send('PUT', `/interviews/${interviewId}`, interview(inHours(150), ['anna']));
  assert.ok((await titles(zoe)).includes('You are off an interview panel'));

  const reminders = async () => (await titles(client)).filter((t) => t === 'Interview within a day').length;
  sendReminders(app.ctx);
  assert.equal(await reminders(), 0, 'still days away');
  app.ctx.db.run('UPDATE interviews SET starts_at = ? WHERE id = ?', inHours(20), interviewId);
  sendReminders(app.ctx);
  sendReminders(app.ctx);
  assert.equal(await reminders(), 1);
});

test('job alerts match new roles only', async () => {
  const seeker = await app.signIn('seeker', 'candidate');
  await seeker.send('PUT', '/job-alert', { keywords: 'python, tableau', department: '' });
  await hr.post('/jobs', jobInput({ title: 'Java Developer', requiredSkills: ['Java', 'SQL'] }));
  assert.deepEqual(await titles(seeker), []);
  const draft = (await hr.post('/jobs', jobInput({ title: 'Analyst', requiredSkills: ['Tableau', 'SQL'], status: 'draft' }))).body.job;
  assert.deepEqual(await titles(seeker), [], 'drafts stay private');
  await hr.post(`/jobs/${draft.id}/status`, { status: 'open' });
  assert.deepEqual(await titles(seeker), ['New role for you']);
  await seeker.send('DELETE', '/job-alert');
  assert.equal((await seeker.get('/job-alert')).body.alert, null);
});

test('the edit form follows the same status rules as the status button', async () => {
  const { jobId } = await applicant();
  assert.equal((await hr.send('PUT', `/jobs/${jobId}`, jobInput({ status: 'draft' }))).status, 409);
});

test('hiring creates a checklist, and closed candidates can rate the process once', async () => {
  const { client, id, jobId } = await atInterview();
  assert.equal((await hr.post(`/applications/${id}/onboarding`)).status, 409, 'not hired yet');
  assert.equal((await client.post(`/applications/${id}/survey`, { rating: 5 })).status, 409, 'not decided yet');
  await hr.post(`/applications/${id}/interviews`, interview(new Date().toISOString()));
  await anna.post(`/applications/${id}/scorecards`, {
    ratings: ['a', 'b'].map((questionId) => ({ questionId, score: 5, evidenceNote: 'Clear, measured result.' })), recommendation: 'hire',
  });
  await hr.post(`/applications/${id}/offer`, {
    salary: 'PKR 250,000', startDate: inHours(700).slice(0, 10), expiresAt: inHours(100).slice(0, 10), message: '', note: 'Highest panel scores for this role.',
  });
  const { offers } = (await client.get(`/applications/${id}`)).body;
  assert.equal((await client.post(`/offers/${offers[0].id}/respond`, { accept: true })).status, 200);

  const tasks = (await client.get(`/applications/${id}`)).body.onboarding;
  assert.ok(tasks.length >= 5);
  assert.equal((await client.send('PATCH', `/applications/${id}/onboarding/${tasks[0].id}`, { done: true })).status, 403);
  for (const task of tasks) await hr.send('PATCH', `/applications/${id}/onboarding/${task.id}`, { done: true });
  assert.ok((await titles(client)).includes('Onboarding complete'));
  assert.equal((await hr.post(`/jobs/${jobId}/status`, { status: 'open' })).status, 409, 'a full role cannot reopen without more openings');

  assert.equal((await client.post(`/applications/${id}/survey`, { rating: 9 })).status, 400);
  assert.equal((await client.post(`/applications/${id}/survey`, { rating: 5, comment: 'Ayesha Noor says thanks' })).status, 201);
  assert.equal((await client.post(`/applications/${id}/survey`, { rating: 1 })).status, 409);
  const { experience } = (await hr.get('/admin/analytics')).body;
  assert.deepEqual([experience.responses, experience.average, experience.comments], [1, null, []], 'hidden while one person could be identified');
});

test('announcements reach only their audience', async () => {
  const { settings } = (await hr.get('/admin/settings')).body;
  await hr.send('PUT', '/admin/settings', { ...settings, announcement: 'Panel training on Friday', announcementAudience: 'staff' });
  const seen = async (client: Client) => (await client.get('/public/meta')).body.announcement;
  const { client } = await applicant();
  assert.deepEqual([await seen(anna), await seen(client), await seen(app.guest())], ['Panel training on Friday', '', '']);
  assert.equal((await anna.get('/admin/templates')).status, 403);
  assert.ok((await hr.get('/admin/templates')).body.templates.length >= 3);
});

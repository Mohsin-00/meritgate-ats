import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { seed } from './seed.ts';
import { applicationInput, jobInput, startTestServer, type Client } from './testing.ts';

let app: Awaited<ReturnType<typeof startTestServer>>;
let hr: Client;
let anna: Client;
let ben: Client;
let candidates = 0;
before(async () => {
  app = await startTestServer();
  hr = await app.signIn('hr', 'hr_admin');
  anna = await app.signIn('anna', 'panelist');
  ben = await app.signIn('ben', 'panelist');
});
after(() => app.stop());

const NOTE = 'Evidence was weaker than the role requires.';
const score = (value: number) => ({
  ratings: ['a', 'b'].map((questionId) => ({ questionId, score: value, evidenceNote: 'Gave a concrete example.' })),
  recommendation: 'hire',
});
const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString();
const interview = (panelistIds: string[], startsAt = new Date().toISOString()) => ({
  startsAt, durationMin: 45, mode: 'video', location: 'https://meet.example.test/x', panelistIds,
});
const offer = (overrides = {}) => ({
  salary: 'PKR 250,000', startDate: inDays(30).slice(0, 10), expiresAt: inDays(7).slice(0, 10), message: '',
  note: 'Highest panel scores with strong evidence.', ...overrides,
});

async function apply(jobOverrides = {}, existingJobId?: string) {
  const jobId = existingJobId ?? (await hr.post('/jobs', jobInput(jobOverrides))).body.job.id;
  candidates += 1;
  const candidate = await app.signIn(`applicant${candidates}`, 'candidate');
  const { id } = (await candidate.post('/applications', applicationInput(jobId))).body;
  return { jobId, candidate, id };
}
const stageOf = async (id: string): Promise<string> => (await hr.get(`/applications/${id}`)).body.application.stage;

test('full journey: apply, interview, sealed scoring, offer, hire, role auto-closes', async () => {
  const { jobId, candidate, id } = await apply();
  assert.equal((await anna.get(`/applications/${id}`)).status, 404, 'unassigned panelists see nothing');
  assert.equal((await hr.post(`/applications/${id}/interviews`, interview(['anna']))).status, 409, 'not at interview stage yet');
  assert.equal((await hr.post(`/applications/${id}/stage`, { stage: 'interview_panel' })).status, 200);
  assert.equal((await hr.post(`/applications/${id}/interviews`, interview(['anna', 'ben']))).status, 201);

  const view = (await anna.get(`/applications/${id}`)).body;
  assert.equal(view.identityStatus, undefined);
  assert.equal(view.notes, undefined);
  assert.equal((await anna.post(`/applications/${id}/scorecards`, score(5))).status, 201);
  assert.equal((await anna.post(`/applications/${id}/scorecards`, score(5))).status, 409, 'one scorecard each');
  assert.equal(await stageOf(id), 'interview_panel', 'waits for the whole panel');

  const sealed = (await ben.get(`/applications/${id}`)).body;
  assert.equal(sealed.scorecardsSealed, true);
  assert.deepEqual(sealed.scorecards, []);
  await ben.post(`/applications/${id}/scorecards`, score(3));
  assert.equal((await ben.get(`/applications/${id}`)).body.scorecards.length, 2);

  const calibrating = (await hr.get(`/applications/${id}`)).body;
  assert.equal(calibrating.application.stage, 'calibration');
  assert.ok(calibrating.biasAlerts.some((alert: { type: string }) => alert.type === 'panel_divergence'));
  assert.equal((await hr.post(`/applications/${id}/reveal`, { reason: 'Preparing the offer letter' })).body.identity.fullName, 'Ayesha Noor');

  assert.equal((await hr.post(`/applications/${id}/offer`, offer({ note: 'ok' }))).status, 400, 'rationale required');
  assert.equal((await hr.post(`/applications/${id}/offer`, offer())).status, 201);
  const mine = (await candidate.get(`/applications/${id}`)).body;
  assert.equal(mine.offers[0].status, 'pending');
  assert.doesNotMatch(JSON.stringify(mine), /Highest panel scores|Name hr/, 'internal reasoning stays internal');
  assert.equal((await hr.post(`/offers/${mine.offers[0].id}/respond`, { accept: true })).status, 403, 'HR cannot accept for them');
  assert.equal((await candidate.post(`/offers/${mine.offers[0].id}/respond`, { accept: true })).status, 200);
  assert.equal(await stageOf(id), 'hired');
  assert.equal((await hr.get(`/jobs/${jobId}`)).body.job.status, 'closed');
});

test('illegal stage moves and unexplained rejections are refused', async () => {
  const { id } = await apply();
  assert.equal((await hr.post(`/applications/${id}/stage`, { stage: 'calibration', note: NOTE })).status, 409);
  assert.equal((await hr.post(`/applications/${id}/stage`, { stage: 'hired' })).status, 400);
  assert.equal((await hr.post(`/applications/${id}/stage`, { stage: 'rejected' })).status, 400);
  assert.equal((await hr.post(`/applications/${id}/stage`, { stage: 'rejected', note: NOTE, feedback: 'Build more SQL depth.' })).status, 200);
});

test('candidates see feedback but never the internal reason', async () => {
  const { id, candidate } = await apply();
  await hr.post(`/applications/${id}/stage`, { stage: 'rejected', note: NOTE, feedback: 'Build more SQL depth.' });
  const body = (await candidate.get(`/applications/${id}`)).body;
  assert.equal(body.feedback, 'Build more SQL depth.');
  assert.doesNotMatch(JSON.stringify(body), /weaker than/);
});

test('duplicates, closed roles and past closing dates are refused; withdrawing allows re-applying', async () => {
  const { jobId, candidate, id } = await apply();
  assert.equal((await candidate.post('/applications', applicationInput(jobId))).status, 409);
  assert.equal((await candidate.post(`/applications/${id}/withdraw`)).status, 200);
  assert.equal((await candidate.post('/applications', applicationInput(jobId))).status, 201);
  const closed = (await hr.post('/jobs', jobInput({ status: 'closed' }))).body.job.id;
  const expired = (await hr.post('/jobs', jobInput({ closesAt: '2020-01-01' }))).body.job.id;
  assert.equal((await candidate.post('/applications', applicationInput(closed))).status, 409);
  assert.equal((await candidate.post('/applications', applicationInput(expired))).status, 409);
});

test('panelists cannot be double-booked or score before the interview', async () => {
  const first = await apply();
  const second = await apply();
  for (const { id } of [first, second]) await hr.post(`/applications/${id}/stage`, { stage: 'interview_panel' });
  assert.equal((await hr.post(`/applications/${first.id}/interviews`, interview(['anna'], inDays(2)))).status, 201);
  const clash = await hr.post(`/applications/${second.id}/interviews`, interview(['anna'], inDays(2)));
  assert.equal(clash.status, 409);
  assert.equal((await hr.post(`/applications/${second.id}/interviews`, interview(['ben'], inDays(2)))).status, 201);
  assert.equal((await hr.post(`/applications/${first.id}/interviews`, interview(['ben'], inDays(-2)))).status, 400);
  assert.equal((await anna.post(`/applications/${first.id}/scorecards`, score(4))).status, 409);
  const calendar = await anna.get(`/interviews/${(await anna.get(`/applications/${first.id}`)).body.interviews[0].id}/calendar.ics`);
  assert.match(calendar.body, /BEGIN:VEVENT/);
  assert.doesNotMatch(calendar.body, /Ayesha/);
});

test('incomplete or duplicated ratings are refused', async () => {
  const { id } = await apply();
  await hr.post(`/applications/${id}/stage`, { stage: 'interview_panel' });
  await hr.post(`/applications/${id}/interviews`, interview(['hr']));
  const one = score(4).ratings[0];
  assert.equal((await hr.post(`/applications/${id}/scorecards`, { ratings: [one], recommendation: 'hire' })).status, 400);
  assert.equal((await hr.post(`/applications/${id}/scorecards`, { ratings: [one, one], recommendation: 'hire' })).status, 400);
  assert.equal((await hr.post(`/applications/${id}/scorecards`, score(4))).status, 201);
});

test('questions lock after scoring starts, and roles with applicants cannot be deleted', async () => {
  const { id, jobId } = await apply();
  await hr.post(`/applications/${id}/stage`, { stage: 'interview_panel' });
  const cara = await app.signIn('cara', 'panelist');
  assert.equal((await hr.post(`/applications/${id}/interviews`, interview(['cara']))).status, 201);
  assert.equal((await cara.post(`/applications/${id}/scorecards`, score(4))).status, 201);
  const changed = jobInput();
  changed.interviewQuestions[0].prompt = 'A completely different question';
  assert.equal((await hr.send('PUT', `/jobs/${jobId}`, changed)).status, 409);
  assert.equal((await hr.send('PUT', `/jobs/${jobId}`, jobInput({ title: 'Renamed role' }))).status, 200);
  assert.equal((await hr.send('DELETE', `/jobs/${jobId}`)).status, 409);
});

test('offers cannot exceed openings, and lapse back to calibration', async () => {
  const first = await apply({ openings: 1 });
  const second = await apply({}, first.jobId);
  for (const { id } of [first, second]) {
    app.ctx.db.run(`UPDATE applications SET stage = 'calibration' WHERE id = ?`, id);
    app.ctx.db.run(
      `INSERT INTO scorecards VALUES (?, ?, 'anna', 'Anna', 'Dept', '[]', 4, 'hire', ?)`, `sc-${id}`, id, app.ctx.now(),
    );
  }
  assert.equal((await hr.post(`/applications/${first.id}/offer`, offer())).status, 201);
  assert.equal((await hr.post(`/applications/${second.id}/offer`, offer())).status, 409);
  app.ctx.db.run(`UPDATE offers SET expires_at = '2020-01-01' WHERE application_id = ?`, first.id);
  const offerId = app.ctx.db.get('SELECT id FROM offers WHERE application_id = ?', first.id)!.id;
  assert.equal((await first.candidate.post(`/offers/${offerId}/respond`, { accept: true })).status, 409);
  assert.equal(await stageOf(first.id), 'calibration');
});

test('bulk moves apply valid items and report the rest', async () => {
  const first = await apply();
  const second = await apply();
  await second.candidate.post(`/applications/${second.id}/withdraw`);
  const { body } = await hr.post('/applications/bulk-stage', { ids: [first.id, second.id], stage: 'interview_panel' });
  assert.equal(body.moved, 1);
  assert.equal(body.skipped.length, 1);
});

test('retention erases only old, closed applications', async () => {
  const old = await apply();
  const recent = await apply();
  for (const { id } of [old, recent]) await hr.post(`/applications/${id}/stage`, { stage: 'rejected', note: NOTE });
  app.ctx.db.run('UPDATE applications SET stage_changed_at = ? WHERE id = ?', inDays(-200), old.id);
  await hr.send('PUT', '/admin/settings', { ...app.ctx.settings(), retentionDays: 180 });
  assert.equal((await hr.post('/admin/retention', { confirm: true })).body.erased, 1);
  assert.equal((await hr.get(`/applications/${old.id}`)).body.identityStatus, 'erased');
  assert.notEqual((await hr.get(`/applications/${recent.id}`)).body.identityStatus, 'erased');
});

test('demo data seeds an empty workspace and produces consistent analytics', async () => {
  const demo = await startTestServer();
  try {
    await seed(demo.ctx);
    const admin = await demo.signIn('extra-admin', 'hr_admin');
    const { body } = await admin.get('/admin/analytics');
    assert.equal(body.totals.applications, 16);
    const counts = body.funnel.map((step: { count: number }) => step.count);
    assert.deepEqual(counts, [...counts].sort((a: number, b: number) => b - a), 'the funnel only narrows');
    assert.equal(demo.ctx.verifyAudit().ok, true);
    await assert.rejects(seed(demo.ctx), /already has data/);
  } finally {
    await demo.stop();
  }
});

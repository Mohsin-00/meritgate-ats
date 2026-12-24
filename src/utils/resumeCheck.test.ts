import assert from 'node:assert/strict';
import test from 'node:test';
import { checkResume } from './resumeCheck.ts';

const STRONG = `Summary
Engineer focused on reliable web services.
Email: sam@example.com Phone: +92 300 1234567
Experience
- Built a React dashboard used by 2,000 users
- Reduced page load by 45%
- Led a team migration that saved 12 hours a week
- Automated tests for 8 projects
- Designed SQL reports
Education
BS Computer Science
Skills: React, SQL, Docker
${'Delivered dependable features with careful review and clear documentation. '.repeat(26)}`;

test('a well-structured resume scores higher than a bare one', () => {
  const strong = checkResume(STRONG, ['React', 'SQL']);
  const weak = checkResume('I am looking for a job. I like computers.', ['React', 'SQL']);
  assert.ok(strong.score >= 90, `got ${strong.score}`);
  assert.ok(weak.score <= 20, `got ${weak.score}`);
});

test('missing skills and sections are named in the advice', () => {
  const result = checkResume('Skills: React\nExperience\n- Built things', ['React', 'Kubernetes']);
  assert.deepEqual(result.match?.missing, ['Kubernetes']);
  assert.match(result.items.find((item) => item.id === 'sections')!.advice, /Education, Summary/);
});

test('an empty resume does not crash or score', () => {
  const result = checkResume('');
  assert.ok(result.score <= 10);
  assert.equal(result.match, null);
});

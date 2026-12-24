import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAndRedactCv } from './cvProcessor.ts';

const SAMPLE_RAW_CV = `
Bilal Ahmed Khan
Email: bilal.khan99@example.com | Phone: +92-321-8899001
LinkedIn: https://linkedin.com/in/bilalahmedkhan
Address: 42 Model Town, Lahore

Professional Summary
QA Automation Engineer with 3 years of experience building Playwright and TypeScript end-to-end test suites and CI/CD pipelines.

Work Experience
Senior QA Engineer (2023 - Present)
- Migrated legacy manual test scripts into Playwright and API Testing harnesses, reducing regression cycle time by 70%.
- Partnered with release leads on Bug Triage and SQL verification.

Education
BS Software Engineering, University of Lahore, Class of 2022

Skills: Playwright, TypeScript, API Testing, CI/CD Pipelines, SQL
`;

test('parseAndRedactCv isolates PII fields cleanly', () => {
  const result = parseAndRedactCv(SAMPLE_RAW_CV, [
    'Playwright',
    'TypeScript',
    'API Testing',
    'CI/CD Pipelines',
    'Bug Triage',
  ]);

  assert.equal(result.extractedPii.fullName, 'Bilal Ahmed Khan');
  assert.equal(result.extractedPii.email, 'bilal.khan99@example.com');
  assert.equal(result.extractedPii.phone, '+92-321-8899001');
  assert.match(result.extractedPii.university, /University of Lahore/i);
  assert.equal(result.extractedPii.graduationYear, '2022');
});

test('parseAndRedactCv scrubs all PII from blinded resume text', () => {
  const result = parseAndRedactCv(SAMPLE_RAW_CV, ['Playwright', 'TypeScript']);

  assert.equal(result.redactedCvText.includes('Bilal Ahmed Khan'), false);
  assert.equal(result.redactedCvText.includes('bilal.khan99@example.com'), false);
  assert.equal(result.redactedCvText.includes('+92-321-8899001'), false);
  assert.equal(result.redactedCvText.includes('University of Lahore'), false);
  assert.equal(result.redactedCvText.includes('2022'), false);
  assert.equal(result.redactedCvText.includes('linkedin.com'), false);
  assert.equal(result.redactedCvText.includes('[REDACTED NAME]'), true);
  assert.equal(result.redactedCvText.includes('[REDACTED EMAIL]'), true);
  assert.equal(result.redactedCvText.includes('[REDACTED INSTITUTION]'), true);
  assert.equal(result.redactedCvText.includes('[REDACTED PERSONAL DATA]'), true);
});

test('parseAndRedactCv computes experience, skills, and JS match percentage', () => {
  const result = parseAndRedactCv(SAMPLE_RAW_CV, [
    'Playwright',
    'TypeScript',
    'API Testing',
    'CI/CD Pipelines',
    'Bug Triage',
  ]);

  assert.equal(result.extractedProfile.yearsExperience, 3);
  assert.equal(result.skillMatch.score, 100);
  assert.equal(result.skillMatch.matched.length, 5);
  assert.equal(result.skillMatch.missing.length, 0);
  assert.match(result.extractedProfile.educationSummary, /BS Software Engineering/i);
});

test('parseAndRedactCv extracts expected end year from ranges like 2023-2027 (expected)', () => {
  const expectedRangeCv = `
Ali Hassan
Email: ali@example.com | Phone: +92-300-1122334

Education
BS Software Engineering, FAST-NUCES
2023-2027 (expected)
FSc Pre-Engineering, Beaconhouse College (2021-2023)

Skills: React, TypeScript, Node.js
`;

  const result = parseAndRedactCv(expectedRangeCv, ['React', 'TypeScript']);
  assert.equal(result.extractedPii.graduationYear, '2027');
  assert.equal(result.extractedPii.university, 'FAST-NUCES');
  assert.equal(result.extractedProfile.educationSummary, 'BS Software Engineering');
  assert.equal(result.redactedCvText.includes('2027'), false);
  assert.equal(result.redactedCvText.includes('[REDACTED YEAR]'), true);

  const labeledCv = `
Zara Khan
Email: zara@example.com | Phone: +92-300-4455667
Graduation Year: 2023-2027 (expected)
University: NUST University
Degree: BS Computer Science
Skills: Python, SQL
`;
  const labeledResult = parseAndRedactCv(labeledCv, ['Python', 'SQL']);
  assert.equal(labeledResult.extractedPii.graduationYear, '2027');
});

test('parseAndRedactCv redacts every email and phone, not just the first', () => {
  const { redactedCvText } = parseAndRedactCv(
    'Sara Malik\nEmail: sara@example.com\nAlternate: sara.m@example.org\nPhone: +92-300-1112223\nWhatsApp +92 333 4445556\nSkills: SQL',
  );
  assert.doesNotMatch(redactedCvText, /@example|1112223|4445556/);
});

test('ordinary words are not mistaken for degrees or skills', () => {
  const { extractedProfile } = parseAndRedactCv(
    'Omar Aziz\nI want to be part of an excellent digital team\nEducation\nBS Computer Science\nSkills: JavaScript',
  );
  assert.equal(extractedProfile.educationSummary, 'BS Computer Science');
  assert.deepEqual(extractedProfile.skills, ['JavaScript']);
});

test('the institution is hidden when its graduation year is in brackets', () => {
  const cv = 'Name: Bilal Raza\nEducation\nBS Software Engineering, Example University (2022)\nExperience\nBuilt services at scale';
  const parsed = parseAndRedactCv(cv, []);
  assert.equal(parsed.extractedPii.university, 'Example University');
  assert.doesNotMatch(parsed.redactedCvText, /Example University|2022/);
});

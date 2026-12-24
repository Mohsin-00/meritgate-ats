import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arrayBufferToBase64,
  hasReadableTextLayer,
} from './fileText.ts';

test('hasReadableTextLayer distinguishes blank or symbol-only PDF output from real resume text', () => {
  assert.equal(hasReadableTextLayer(''), false);
  assert.equal(hasReadableTextLayer('   \n\n  ---  '), false);
  assert.equal(hasReadableTextLayer('Page 1'), false);
  assert.equal(
    hasReadableTextLayer('BS Software Engineering FAST-NUCES 2023-2027 (expected)'),
    true,
  );
});

test('arrayBufferToBase64 encodes binary PDF/image buffers cleanly', () => {
  const sample = new TextEncoder().encode('%PDF-1.4\nMeritGate Resume');
  const encoded = arrayBufferToBase64(sample.buffer);
  assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), '%PDF-1.4\nMeritGate Resume');
});

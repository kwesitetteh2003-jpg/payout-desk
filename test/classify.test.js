import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyFailure } from '../src/lib/classify.js';

const cases = [
  ['Could not resolve account name: wallet number not found', 'INVALID_ACCOUNT'],
  ['Account name does not match recipient', 'NAME_MISMATCH'],
  ['Insufficient balance to complete transfer', 'INSUFFICIENT_FLOAT'],
  ['Transaction limit exceeded for receiver', 'LIMIT_EXCEEDED'],
  ['Transfer timed out at destination', 'TIMEOUT'],
  ['Request timeout', 'TIMEOUT'],
  ['Duplicate transfer reference', 'DUPLICATE'],
  ['Service unavailable, try again later', 'PROVIDER_UNAVAILABLE'],
  ['something odd happened', 'UNKNOWN'],
  ['', 'UNKNOWN'],
];

for (const [reason, code] of cases) {
  test(`classifies "${reason}" as ${code}`, () => {
    assert.equal(classifyFailure({ reason }), code);
  });
}

test('reversal event with no reason is REVERSED', () => {
  assert.equal(classifyFailure({ reason: '', event: 'transfer.reversed' }), 'REVERSED');
});

// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shift } from '../src/values.ts';

test('shift moves the decimal point and drops the zeros at the end', () => {
  assert.equal(shift('0.125', 2), '12.5');
  assert.equal(shift('5', -2), '0.05');
  assert.equal(shift('-1.500', 1), '-15');
  assert.equal(shift('-0.00', 2), '0');
});

test('shift of a number with very many zeros is quick', () => {
  const zeros = '0'.repeat(100_000);
  const started = performance.now();
  assert.equal(shift('1.' + zeros + '1', 2), '100.' + zeros.slice(2) + '1');
  assert.ok(performance.now() - started < 1000, 'took ' + Math.round(performance.now() - started) + ' ms');
});

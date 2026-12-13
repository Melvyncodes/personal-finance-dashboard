import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from './model.mjs';

test('sample totals and largest gap', () => {
  assert.deepEqual(analyze("Pay,1800.00\nRent,-700\nFood,-125\nBooks,-90").map(row => row[1]), ['$1800.00','$915.00','$885.00','Books $90.00, Food $125.00','Rent $700.00']);
});

test('equal expenses stay together', () => {
  assert.equal(analyze('A,-0.10\nB,-0.10')[4][1], 'None');
});

test('reject malformed entries', () => {
  for (const input of ['', ' ,2','A,1.234','A,NaN']) assert.throws(() => analyze(input));
});

test('income only', () => {
  assert.equal(analyze('Gift,0.30')[2][1], '$0.30');
});

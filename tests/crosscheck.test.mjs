import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { standardComparison } from '../src/crosscheck.ts';
import { decide } from '../src/policy.ts';

test('only explain a changed two-model finding on a completed Extended photo', async () => {
  const records = await readFile('evaluation/check-06/readings.jsonl', 'utf8');
  let changed = 0;
  for (const { rows } of records.trim().split('\n').map(JSON.parse)) {
    const report = rows.at(-1).report;
    const comparison = standardComparison(report);
    if (report.kind === 'video') {
      assert.equal(comparison, undefined);
      continue;
    }
    const small = { ...report, mode:'standard', measurements:report.measurements.slice(0,2) };
    assert.equal(standardComparison(small), undefined);
    assert.equal(standardComparison({ ...report, failed:['smaug'] }), undefined);
    const expected = decide(small);
    if (expected.kind === decide(report).kind) assert.equal(comparison, undefined);
    else {
      assert.deepEqual(comparison, expected);
      changed++;
    }
  }
  assert.equal(changed, 18);
});

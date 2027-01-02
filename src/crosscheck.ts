import { decide, modelIDs } from './policy.ts';
import type { Result } from './types.ts';

// Extended photos include the exact two Standard passes. Video modes
// sample different timestamps, so this comparison would be misleading there.
export function standardComparison(result: Result) {
  if (result.kind !== 'image' || result.mode !== 'extended' || result.failed.length) return;
  const ids = modelIDs('standard');
  const measurements = result.measurements.filter(m => ids.includes(m.id));
  const standard = decide({ ...result, mode: 'standard', measurements });
  const extended = decide(result);
  if (standard.kind === extended.kind || extended.kind === 'unknown' || standard.kind === 'unknown') return;
  return standard;
}

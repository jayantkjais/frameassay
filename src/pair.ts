import { describePreview } from './differences.ts';
import type { PreviewCheck } from './differences.ts';
import { exportMethod, exportLimit, explainExport } from './jpeg.ts';
import type { ExportCheck, Simulation } from './jpeg.ts';
import { exportData } from './report.ts';
import type { Still } from './types.ts';

// Keep the report boundary explicit. Files, filenames, preview URLs, image
// data and sample metadata must never be included in a saved comparison.
export type PhotoCheck = { result:Still; elapsed:number|null; sizeBytes:number; simulation?:Simulation };

export const comparisonLimit='A difference cannot establish an AI edit, the order of the files or whether one came from the other.';
export const previewMethod='Both previews use the same dimensions, orientation correction, a white background and a 512 px long edge. The mean uses absolute RGB channel differences on a 0–255 scale before display amplification.';

export function comparisonData(a:PhotoCheck,b:PhotoCheck,check:PreviewCheck,replay?:ExportCheck) {
  const summarize=({result,elapsed,sizeBytes,simulation}:PhotoCheck)=>({
    sizeBytes, inspection:exportData(result,elapsed,undefined,simulation)
  });
  return {
    schema:'frameassay/comparison/v1',
    A:summarize(a), B:summarize(b),
    comparison:{
      matchingBytes:a.result.digest===b.result.digest,
      preview:check,
      jpegExport:replay?{...replay,method:exportMethod,summary:explainExport(replay).join('. '),limitations:exportLimit}:undefined,
      method:check.status==='measured'?previewMethod:undefined,
      summary:describePreview(check),
      limitations:comparisonLimit
    }
  };
}

// Margins are distances to a development threshold, never probabilities.
export function texture(vector, model) {
  if (vector.length !== 96 || !vector.every(Number.isFinite)) throw Error('Invalid feature vector');
  let total = model.base;
  for (const tree of model.trees) {
    let node = tree[0];
    while (Array.isArray(node)) {
      const [index, cut, left, right] = node;
      node = tree[vector[index] <= cut ? left : right];
    }
    total += node;
  }
  return total - model.cut;
}

function logit(value) {
  const p = Math.min(.995, Math.max(.005, value));
  return Math.log(p / (1 - p));
}

export function combine(report, model) {
  const rows = [];
  for (const frame of report.frames ?? [report]) {
    if (frame.repeatOf != null || frame.measurements.length < 2) continue;
    const [first, second] = frame.measurements;
    if (first.id !== 'frontier' || second.id !== 'pe_small') return null;
    const a = [first.primary, first.resaved], b = [second.primary, second.resaved];
    const row = [Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)];
    if (!report.frames) {
      if (frame.views?.length !== 2) return null;
      const sides = frame.views.map(m => Math.min(m.primary, m.resaved));
      row.push(...[row[0], ...sides].sort((x, y) => x - y));
    }
    if (!row.every(Number.isFinite)) return null;
    rows.push(row.map(logit));
  }
  if (!rows.length || (report.frames && rows.length < 3)) return null;
  const columns = rows[0].map((_, i) => rows.map(r => r[i]));
  const values = report.frames ? [
    ...columns.map(c => c.reduce((s, x) => s + x, 0) / c.length),
    ...columns.map(c => Math.min(...c)),
    ...columns.map(c => Math.max(...c)),
  ] : rows[0];
  if (values.length !== model.weight.length) return null;
  return values.reduce((s, x, i) => s + x * model.weight[i], model.base) - model.cut;
}

// Limit the experiment to previously inconclusive Standard checks.
export function additionalSignal(report, previous, model) {
  if (previous !== 'mixed' || report.mode !== 'standard' || report.region ||
      (report.frames ?? [report]).some(f => f.failed.length)) return false;
  const margin = combine(report, model);
  return margin !== null && margin > 0;
}

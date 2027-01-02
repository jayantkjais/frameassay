// Compare to thresholds selected on grouped development folds, not the test cohort.
export function classify(vector, model) {
  if (vector.length !== model.size || !vector.every(Number.isFinite)) throw Error('Invalid sample.');
  let score=model.base;
  for (const tree of model.trees) {
    let node=tree[0];
    while (Array.isArray(node)) {
      const [index,threshold,left,right]=node;
      node=tree[vector[index]<=threshold?left:right];
    }
    score+=node;
  }
  return score>=model.cut ? 'flag' : score>=model.review ? 'review' : 'unclear';
}

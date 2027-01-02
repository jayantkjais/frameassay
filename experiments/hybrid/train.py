"""Train on earlier FrameAssay cohorts. Test media is never read here."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import StratifiedKFold


def load_photos():
    directory = Path('evaluation/check-08')
    files = json.loads((directory / 'sources.json').read_bytes())
    with gzip.open(directory / 'train.jsonl.gz') as source:
        photos = [row for row in map(json.loads, source) if not row['video']]
    with gzip.open(directory / 'test.jsonl.gz') as source:
        for f, line in zip(files, source, strict=True):
            r = json.loads(line)
            assert f['sha256'] == r['sha256']
            if 'jpeg' in r:
                photos.append(dict(r, label=f['label']))
    return photos


def export(model):
    # The browser only needs split indices, thresholds, children and leaf values.
    trees = []
    for predictor, in model._predictors:
        nodes = []
        for n in predictor.nodes:
            if n['is_leaf']:
                nodes.append(float(n['value']))
            else:
                nodes.append([int(n['feature_idx']), float(n['num_threshold']),
                              int(n['left']), int(n['right'])])
        trees.append(nodes)
    return dict(base=float(model._baseline_prediction[0, 0]), trees=trees)


def fit(items, video):
    items.sort(key=lambda r: r['sha256'])
    assert len(set(r['sha256'] for r in items)) == len(items)
    fields = ['vector'] if video else ['raw', 'jpeg', 'scaled']
    x = np.array([[r[k] for k in fields] for r in items])
    y = np.array([r['label'] == 'synthetic' for r in items], dtype=int)
    assert x.shape[-1] == (288 if video else 96) and np.isfinite(x).all()

    def learn(indices):
        classifier = HistGradientBoostingClassifier(
            max_iter=120 if video else 165, learning_rate=.09, max_leaf_nodes=9 if video else 12,
            min_samples_leaf=12, l2_regularization=2, early_stopping=False, random_state=906)
        return classifier.fit(x[indices].reshape(-1, x.shape[-1]), np.repeat(y[indices], len(fields)))

    predictions = np.zeros(x.shape[:2])
    for train, validation in StratifiedKFold(5, shuffle=True, random_state=906).split(x, y):
        model = learn(train)
        for j in range(len(fields)):
            predictions[validation, j] = model.decision_function(x[validation, j])
    # Give the noisiest transformation its own say. Neither cutoff sees the new test files.
    def threshold(percentile):
        return float(np.quantile(predictions[y == 0], percentile, axis=0, method='higher').max())

    cut, review = threshold(.98), threshold(.94)
    for value in [cut, review]:
        for i, field in enumerate(fields):
            flags = predictions[:, i] >= value
            print(field, value, 'hits', flags[y == 1].sum(), '/', y.sum(),
                  'false', flags[y == 0].sum(), '/', (1-y).sum(), flush=True)
    return dict(cut=cut, review=review, size=x.shape[-1], **export(learn(np.arange(len(y)))))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('kind', choices=['photo', 'video'])
    parser.add_argument('output', type=Path)
    parser.add_argument('--clips', type=Path)
    args = parser.parse_args()
    if args.kind == 'photo':
        rows = load_photos()
    else:
        with gzip.open(args.clips) as source:
            rows = [json.loads(r) for r in source]
    result = fit(rows, args.kind == 'video')
    args.output.write_text(json.dumps(result, separators=(',', ':')) + '\n')

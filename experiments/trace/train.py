"""Train the small residual models. Each file, including all its views, stays in one fold."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import StratifiedKFold
from sklearn.metrics import roc_auc_score


def estimator():
    return HistGradientBoostingClassifier(
        max_iter=90, learning_rate=.095, max_leaf_nodes=7, min_samples_leaf=10,
        l2_regularization=2, early_stopping=False, random_state=515
    )


def compact(model):
    # One binary tree per iteration. Store only the split, its children and
    # leaf values. The browser evaluator checks feature length and finite values.
    trees = []
    for predictor, in model._predictors:
        tree = []
        for node in predictor.nodes:
            if node['is_leaf']:
                tree.append(float(node['value']))
            else:
                tree.append([int(node['feature_idx']), float(node['num_threshold']),
                             int(node['left']), int(node['right'])])
        trees.append(tree)
    return dict(base=float(model._baseline_prediction[0, 0]), trees=trees)


def fit(items, video):
    keys = ['raw', 'scaled'] if video else ['raw', 'jpeg', 'scaled']
    x = np.array([[r[k] for k in keys] for r in items], dtype=float)
    y = np.array([r['label'] == 'synthetic' for r in items], dtype=int)
    assert x.shape == (len(items), len(keys), 96) and np.isfinite(x).all()

    def learn(idx):
        return estimator().fit(x[idx].reshape(-1, 96), np.repeat(y[idx], len(keys)))

    scores = np.zeros(x.shape[:2])
    for train, valid in StratifiedKFold(5, shuffle=True, random_state=515).split(y, y):
        fold = learn(train)
        for j in range(len(keys)):
            scores[valid, j] = fold.decision_function(x[valid, j])
    # Avoid an operating point driven by a high score on only one type
    # of reference material. Calibrate to the worst view per reference.
    negative = scores[y == 0].max(axis=1)
    cut = max(0., float(np.quantile(negative, .98, method='higher')))
    print('Video' if video else 'Photo', 'AI / reference', y.sum(), len(y)-y.sum(), 'cut', round(cut, 3))
    for key, values in zip(keys, scores.T):
        hits = values >= cut
        print(key, 'AUC %.3f'%roc_auc_score(y, values), 'recall %.3f'%hits[y == 1].mean(),
              'false alarms %.3f'%hits[y == 0].mean())
    model = learn(np.arange(len(y)))
    return dict(cut=cut, **compact(model))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('features', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    opener = gzip.open if args.features.suffix == ".gz" else open
    with opener(args.features, "rt") as rows:
        data = [json.loads(line) for line in rows]
    assert len({r['sha256'] for r in data}) == len(data)
    assert len({r['version'] for r in data}) == 1
    assert all(r['label'] in ('camera','synthetic') for r in data)
    model = {'features': data[0]['version']}
    for video in (False, True):
        model['video' if video else 'image'] = fit([r for r in data if r['video'] == video], video)
    args.output.write_text(json.dumps(model, separators=(',', ':'))+'\n')

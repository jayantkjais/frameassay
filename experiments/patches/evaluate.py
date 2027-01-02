"""Train two small ridge models and test frozen thresholds on separate sources."""
from pathlib import Path
import argparse
import json
import numpy as np


def load(manifest, features):
    sources = json.loads(Path(manifest).read_text())
    data = {row["sha256"]: row["values"] for row in
            map(json.loads, Path(features).read_text().splitlines())}
    if set(data) != {r["sha256"] for r in sources}:
        raise ValueError("Mismatched media hashes")
    for row in sources:
        # Aggregate before splitting. Never train and test on the same clip.
        frames = np.array(data[row["sha256"]])
        assert frames.shape == (4 if row["name"].endswith(".mp4") else 1, 2, 57)
        assert np.isfinite(frames).all()
        row["features"] = np.median(frames, axis=0)
    return sources


def subset(rows, media):
    chosen = [r for r in rows if r["name"].endswith(".mp4") == (media == "video")]
    return (np.stack([r["features"] for r in chosen]),
            np.array([1 if r["label"] == "synthetic" else -1 for r in chosen]))


def fit(x, y):
    # Original and re-encoded crops are paired observations, each half-weight.
    matrix = x.reshape(-1, x.shape[-1])
    center = matrix.mean(axis=0)
    scale = matrix.std(axis=0).clip(1e-6)
    z = ((matrix - center) / scale).clip(-4, 4)
    weight = np.linalg.solve(z.T @ z + 0.15 * len(z) * np.eye(z.shape[1]),
                             z.T @ y.repeat(2))

    def predict(values):
        rates = ((values - center) / scale).clip(-4, 4) @ weight
        return rates.min(axis=1)

    return predict


def trial(dev, test, media):
    x, y = subset(dev, media)
    # Choose a conservative threshold on out-of-fold scores from development.
    order = np.random.default_rng(606).permutation(len(y))
    held = np.empty(len(y))
    for i in range(5):
        valid = order % 5 == i
        held[valid] = fit(x[~valid], y[~valid])(x[valid])
    threshold = max(0.0, np.quantile(held[y < 0], 0.98))
    new, labels = subset(test, media)
    model = fit(x, y)
    for stage, scores, target in [('cross-validation', held, y), ('new files', model(new), labels)]:
        flagged = scores > threshold
        print(media, stage, 'threshold', round(threshold, 4))
        for sign, label in [(1, 'generated'), (-1, 'reference')]:
            selected = target == sign
            print(label, int(flagged[selected].sum()), '/', int(selected.sum()))
    # Same threshold on a control containing only the JPEG view.
    compressed = model(new[:, 1:, :]) > threshold
    print('JPEG-only flags', int(compressed[labels > 0].sum()), 'generated,',
          int(compressed[labels < 0].sum()), 'reference')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('development')
    parser.add_argument('evaluation')
    args = parser.parse_args()
    development = load('evaluation/holdout.json', args.development)
    validation = load('evaluation/check-06/sources.json', args.evaluation)
    assert not {r['sha256'] for r in development} & {r['sha256'] for r in validation}
    for kind in ('image', 'video'):
        trial(development, validation, kind)

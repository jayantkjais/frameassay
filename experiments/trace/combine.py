"""Fit a small readout from the public Standard measurements, with file-level splits."""
from pathlib import Path
import json
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold


def features(report):
    video = 'frames' in report
    scores = []
    for frame in report.get('frames', [report]):
        if frame.get('repeatOf') is not None or len(frame['measurements']) < 2:
            continue
        first, second = frame['measurements'][:2]
        assert first['id'] == 'frontier' and second['id'] == 'pe_small'
        a = [first['primary'], first['resaved']]
        b = [second['primary'], second['resaved']]
        values = [min(a), min(b), max(a), max(b)]
        if not video:
            sides = [min(m['primary'], m['resaved']) for m in frame['views']]
            assert len(sides) == 2
            values.extend(sorted([min(a), *sides]))
        scores.append(values)
    if not scores or (video and len(scores) < 3):
        return None
    clipped = np.clip(scores, .005, .995)
    logits = np.log(clipped / (1-clipped))
    if not video:
        return logits[0]
    return np.concatenate([logits.mean(axis=0), logits.min(axis=0), logits.max(axis=0)])


def measurements():
    seen = set()
    for data, manifest in [('standard', 'holdout'), ('check-06/readings', 'check-06/sources'),
                           ('check-07/native', 'check-07/sources'), ('check-07/follow-up', 'check-07/follow-up')]:
        files = json.loads(Path('evaluation', manifest+'.json').read_text())
        labels = {item['sha256']: item['label'] for item in files}
        for line in Path('evaluation', data+'.jsonl').read_text().splitlines():
            row = json.loads(line)
            report = row.get('report') or row['rows'][0]['report']
            key = report['digest']
            assert row['sha256'] == key and key not in seen
            seen.add(key)
            values = features(report)
            if values is not None:
                yield report['kind'], key, values, labels[key] == 'synthetic'


def fit(samples):
    samples.sort(key=lambda entry: entry[1])
    x = np.array([row[2] for row in samples])
    y = np.array([row[3] for row in samples])
    scores = np.zeros(len(y))
    model = LogisticRegression(alpha=250)
    for train, test in StratifiedKFold(5, shuffle=True, random_state=871).split(x, y):
        model.fit(x[train], y[train])
        scores[test] = model.decision_function(x[test])
    cut = float(np.quantile(scores[~y], .98, method='higher'))
    print(len(y), 'out-of-fold hits', (scores[y] > cut).sum(), '/', y.sum(),
          'false alarms', (scores[~y] > cut).sum(), '/', (~y).sum())
    model.fit(x, y)
    return dict(n=len(y), cut=cut, base=float(model.intercept_[0]), weight=model.coef_[0].tolist())


if __name__ == '__main__':
    rows = list(measurements())
    fitted = {kind: fit([r for r in rows if r[0] == kind]) for kind in ['image', 'video']}
    Path(__file__).with_name('combined.json').write_text(json.dumps(fitted, indent=2)+'\n')

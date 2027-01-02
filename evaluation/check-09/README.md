# Quick check · 1,350 held-out files

[Results per generator](../../public/quick-results.txt) · [Source manifest](sources.json) · [Decision rules](../../src/evidence.ts) · [Browser memory samples](renderer.jsonl)

The question was whether a small local detector could catch more generated files than the 0.8 experimental texture model. Both were scored on the same new files. Their thresholds were set separately. Neither a review suggestion nor a skipped file counts as a detection.

| Files | Previous flags | Quick flags | Quick rate |
| --- | ---: | ---: | ---: |
| Generated photos | 199 | 347 | 59.8% |
| Reference photos | 1 | 5 | 0.9% |
| Generated videos | 49 | 78 | 55.7% |
| Reference videos | 0 | 2 | 4.0% |

These are visual checks. All 1,350 files also went through the metadata reader. It found no supported source declaration. Forty videos had a credential marker. None established trust with the bundled lists in the separate verification run. Counting these markers as true positives would overstate performance. The signed eagle example is a functional test outside this sample.

## Where the results can mislead

- The sample includes 400 GPT Image 2 and 180 Midjourney images, 400 COCO and 180 other reference photos. Twelve small reference images were skipped and remain in the denominator. Generated image flags fell from 347 to 236 after JPEG quality 88 and to 83 after resizing the short edge to 256 pixels and saving at quality 82.
- Seven video sources contributed 20 generated clips each. Only 50 of 100 planned reference clips were available under the download and size limits. With 50 clips one false alarm changes the rate by two percentage points. On Ray, only 3 of 20 clips were flagged.
- File hashes are disjoint from earlier cohorts. Some corpora recur. Similar scenes, near duplicates and encoding differences can affect the result. Dataset labels are taken from the sources and may contain errors.
- No comparison with a third-party detector at equal size and equal false alarm rate has been run. The two Quick weight files total 128,656 bytes before bundling. The previous model was smaller. Neither number includes the application, browser or decoder.

## Training and replay

The photo model uses 96 measurements from three 144-pixel regions. The video model combines 288 measurements of texture and changes between nearby frames at 12%, 38%, 62% and 88% of the clip. It does not check audio. Frame pairs can miss brief edits.

Training used 6,638 photos from earlier cohorts (including the previous test set) and 1,015 earlier clips. Five stratified folds kept original and transformed versions together. For each transformation, out-of-fold responses on reference files set the 98th percentile for a flag and 94th for review. The highest threshold across transformations was retained. These training percentiles do not guarantee a particular false alarm rate on new files.

Run from the repository root with dependencies installed. Replay uses saved measurements and checks the hashes of the classifiers, rules and data. It does not redownload media.

```sh
node scripts/hybrid.mjs
npm run test:results
```

To refit locally, use Python 3.12, NumPy 2.6.0 and scikit-learn 1.10.0. Training needs no user files.

```sh
python3 experiments/hybrid/train.py photo photo-retrained.json
python3 experiments/hybrid/train.py video video-retrained.json --clips evaluation/check-09/clips.jsonl.gz
```

## Performance

[The profiler](../../experiments/hybrid/profile.mjs) sampled the largest desktop Chrome renderer RSS at roughly 30 ms intervals in a 375 × 667 touch viewport. It measured from picker selection to a usable Quick report after page load. Ten runs took 77–873 ms. The largest observed RSS was 264,503,296 bytes. These runs included a synthetic high-resolution grid and a padded video. Padding tests file size, not decoding complexity. Sampling can miss transient peaks. GPU, browser and other processes are excluded. This is not a physical phone measurement or a 400 MB guarantee.

```sh
npm run build
node experiments/hybrid/profile.mjs public/examples/eagle.png public/examples/leopard.mp4
```

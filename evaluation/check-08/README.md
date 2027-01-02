# What the two new models caught

Both experiments use file-level labels from public datasets. Neither identifies an author or confirms that a file is real. Standard still makes the same decisions as 0.7.0. See the [complete breakdown](../../public/trace-results.txt) for separate results by source, including false alarms and skipped files.

## A second look at inconclusive results

The small readout reuses Standard's Community Forensics and PE Small measurements. It considers both the original and JPEG scores, including three positions for stills. For video it pools the mean, minimum and maximum over at least three distinct usable samples. A regularized logistic model for each medium learned from 1,830 images and 388 clips with sufficient measurements from earlier evaluations. We clipped input scores before converting to log odds and chose the 98th percentile of out-of-fold reference margins as the cutoff, then refit each readout on all eligible development files.

The product only adds a review suggestion on a completed, inconclusive Standard check. A suggestion uses the same pixels and models, so it is correlated evidence. It never overrides a signed record, upgrades a verdict or counts toward Standard detection. Saved decisions stay comparable with earlier reports.

| Fresh subset | Standard flags | Extra suggestions | Flag or suggestion |
| --- | ---: | ---: | ---: |
| Generated pictures | 95/120 | 18 | 113/120 |
| Reference pictures | 1/180 | 5 | 6/180 |
| Generated clips | 61/84 | 7 | 68/84 |
| Reference clips | 1/81 | 2 | 3/81 |

The extra photo errors all came from the 60 Pexels photos. Even in the GPT Image 2 subset, 44 of 60 were flagged and another 10 suggested for review. Reporting 90% detection would count all those suggestions as correct decisions. For Hunyuan the combined coverage was only 7/12. Twelve videos per generator is too small for a stable ranking.

## A separate texture model for small devices

The [extractor](../../experiments/trace/features.mjs) samples three 144 × 144 windows at native resolution. It measures local changes in brightness and color, correlations between nearby residuals and repeating patterns. It pools the 96 measurements by median, including across four sample times for video. Two sets of shallow boosted trees share one 50,148-byte file. No raw filename, label, dimensions or signature goes into a tree.

We trained on 2,149 photos and 407 clips, grouping each file and its transformed views in one of five stratified folds. The cutoff uses the 98th percentile of each reference's highest out-of-fold margin over the tested views. Those transformations cannot reproduce every app's export settings. File fingerprints can still reflect a provider's encoder or resizing pipeline.

| Fresh test | Flags | After resizing and JPEG |
| --- | ---: | ---: |
| Generated pictures | 661/1,900 | 100/1,900 |
| Reference pictures | 5/2,600 | 35/2,600 |
| Generated clips | 114/350 | 140/350 |
| Reference clips | 5/259 | 20/259 |

Eleven reference images were smaller than the 144-pixel minimum. They remain in the denominator as unflagged. The benchmark measures the feature extractor and classifier, without the interactive page's additional size and duration limits. The resized test uses a 256-pixel short edge and browser JPEG quality 82. Clip tests transform individual frames and do not simulate a full video re-encode. Low recall, especially on resized pictures, makes this an experimental option only. It checks neither credentials nor motion.

## Sampling and reproducibility

The [source list](sources.json) records the exact revision, URL, dataset label and SHA-256 for each of 5,109 test files. The [additional development list](development.json) identifies the first 300 Pexels photos. Earlier files appear in [holdout](../holdout.json), [check 06](../check-06/sources.json), [check 07](../check-07/sources.json) and [follow-up](../check-07/follow-up.json). One earlier file could not be sampled by the texture model. Earlier evaluation files used in training no longer qualify as independent tests for these models.

- Image sources include COCO 2017 validation images, GPT Image 2, and the human and generated splits from the MidJourney collection. For extra high-resolution references we used [p1atdev's Pexels collection](https://huggingface.co/datasets/p1atdev/pexels-1k-random) (CC BY-SA 4.0). Archive fragments identify individual images. Sorted paths were shuffled with Python seed 81203, reserving the last 700 for testing.
- Video sources include the [Rapidata collection](https://huggingface.co/datasets/Rapidata/text-2-video-human-preferences-veo3) and [Pexels clips](https://huggingface.co/datasets/minh132/pexels-videos). The seven generated groups are Alpha, Hunyuan, Pika 2.2, Ray 2, Sora, Veo 3 and Wan 2.1.
- For the other sources we shuffled sorted candidates with Python seed 815052 and excluded previously used URLs and known file hashes. We grouped GPT filenames by prompt identifier. Each slot had up to four candidates and a 16 MiB download cap. We obtained 4,409 of 4,500 requested files. The 91 unfilled slots were reference videos. This biases the sample toward shorter, accessible clips. No media is distributed here. Source terms apply to the original media.
- The 465-file subset is part of the 5,109. We selected by numerical slot before scoring. Slots 0–59 per image group, 300–359 for Pexels stills, 0–11 per generated video group and 0–89 for reference videos yielded 300 photos and 165 clips. We used Chrome 159 on macOS for decoding and preprocessing with native ONNX Runtime 1.32 on the same two locked models. The 20 WebAssembly checks in [wasm.jsonl](wasm.jsonl) used the browser runtime directly. Agreement on that subset cannot establish equivalence on every platform.
- We checked exact hashes across splits. Visually similar images, related clips or overlap with third-party pretraining data are still possible. Neither test was an independent certification. Thresholds were set on prior data. We chose to display the extra signal as a review suggestion after observing the error rates.

From the repository root, run `npm run test:results` to verify checksums, split separation and the published counts. For a browser rerun, put licensed media under the names in the manifest and pass the manifest, media folder and a new output path to `node experiments/trace/extract.mjs` after building. For Standard, use `node scripts/benchmark.mjs MEDIA OUTPUT MANIFEST`. Decoder differences can change marginal scores.

Training used Python 3.12, NumPy and scikit-learn 1.10.0. Run these commands in a working copy. The last command rewrites the fitted readout.

```sh
python3 experiments/trace/train.py evaluation/check-08/train.jsonl.gz compact-rebuilt.json
cmp compact-rebuilt.json experiments/trace/compact.json
python3 experiments/trace/combine.py
```

## Renderer memory

[Ten runs](renderer.jsonl) in fresh Chrome 159 sessions at 375 × 667 with touch emulation sampled the largest renderer RSS every 30 ms. The largest observation was 209,797,120 bytes. Each file was tried twice, including the eagle and study images, leopard clip, an approximately 124 MiB padded clip and a synthetic 4,160 × 3,120 JPEG. The padded clip tests container size, not more complex decoding. Run `node experiments/trace/profile.mjs public/examples/study.png public/examples/leopard.mp4` locally on macOS or Linux after building.

This measures the renderer on a Mac, including shared pages, excluding GPU and other processes. Sampling can miss transient peaks. It does not verify total mobile memory under 400 MB. Standard, Lite and Extended use a different runtime.

# Can a few small patches replace the neural model?

**No, on the files we tested.** This experiment is separate from the web app. None of its scores affect user reports.

The goal was a detector small enough to run during a scan of a phone gallery. Instead of reconstructing a whole image with a diffusion model, we measure how neighbouring pixels vary at three scales. We compare colour and brightness, check whether detail repeats on an eight-pixel grid, and measure how the same properties change after a JPEG save. Recompression is a control because codecs can be a shortcut for a detector. See [Fake or JPEG?](https://arxiv.org/abs/2403.17608) and [DIRE](https://arxiv.org/abs/2303.09295) for background.

## Design

- Sample three 192 × 192 crops along a diagonal. Extract 57 numbers per crop and take the median per feature. Repeat on JPEG copies at quality 0.75. Video uses four timestamps and a second median across time.
- Train separate linear ridge models for stills and clips on 326 development files. Keep all views and frames from one file together. Pick a threshold from five-fold out-of-fold reference scores (98th percentile with a floor of zero).
- On 336 other files, flag only when both the input and the JPEG view exceed the threshold. No filename, container or metadata is a classifier input. Decoding can still use considerable memory.

| Separate test | Generated flagged | References flagged |
| --- | ---: | ---: |
| Images | 0 / 120 | 0 / 120 |
| Videos | 17 / 48 | 0 / 48 |
| Images, JPEG view alone | 0 / 120 | 3 / 120 |
| Videos, JPEG view alone | 20 / 48 | 0 / 48 |

The image classifier missed every generated image at the selected threshold. The video result could reflect differences between action footage and generated clips, including resolution, scene content and encoding. A useful next test would pair matched scenes, resizing and encoder settings across unseen sources. This experiment does not measure performance on actual phone hardware.

## Reproduce

Build FrameAssay first. Use the files listed in each manifest under the specified names. The extractor verifies SHA-256 digests and resumes from its output. Use new output paths after changing the code. Evaluation needs Python and NumPy.

```sh
node experiments/patches/extract.mjs evaluation/holdout.json /path/to/dev dev.jsonl
node experiments/patches/extract.mjs evaluation/check-06/sources.json /path/to/test test.jsonl
python3 experiments/patches/evaluate.py dev.jsonl test.jsonl
```

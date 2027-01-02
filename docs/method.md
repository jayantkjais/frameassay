# What FrameAssay measures

A screenshot of a generated picture can have no embedded history. An original with a valid signature can still look ordinary to a detector. FrameAssay keeps these two kinds of evidence separate so that readers can inspect both.

## Quick, the default check

The [metadata reader](../src/metadata.ts) looks for explicit source declarations and recognized tool names before visual analysis. Coverage varies by format. A tool name alone does not establish generation. WebM gets visual analysis only. FrameAssay does not check SynthID.

The [decision rules](../src/evidence.ts) preserve an explicit generation tag if pixels are inconclusive. Untrusted tags stay labeled as editable. Verification is optional. A trusted declaration takes priority, with separate results for editing, generation and conflicting evidence. A camera signature describes a capture step and cannot rule out every change.

The [Quick evaluation](../evaluation/check-09/) covers the two small classifiers built into the page. The larger models below are optional.

## Signed origin

The [reader](../src/cred.ts) uses Content Credentials (C2PA) to validate an embedded record against pinned [issuer and timestamp lists](../public/trust.json). Remote manifest downloads and live revocation requests are disabled. Trust can change after this snapshot. WebM credentials are skipped.

Only a trusted active manifest can supply a signed result. A declared creation using trained algorithmic media, a declared AI composite or edit, and a camera capture are distinct outcomes. Labels come from recognized IPTC source types in C2PA actions. A free-text tag, thumbnail or inactive ingredient cannot label the entire file. An unreadable, untrusted or absent record does not determine origin. Regions and manually extracted stills receive no inherited signature.

## Image evidence

1. The app checks file signatures and dimensions. Limited resolution, near-uniform texture, transparency, flat colors and extreme panoramas can make the pixel check inconclusive.
2. Lite runs Community Forensics alone. The two standard models evaluate the image and a JPEG copy at quality 0.75 with a 2,048-pixel long-edge limit. The UI shows which area each model received. Community Forensics also checks two shifted views of stills. Correlated observations do not count as extra independent votes.
3. The [rule set](../src/policy.ts) checks score stability. A change greater than 0.35 on a central model after compression is enough to withhold a strong result. Community Forensics needs at least 0.85 on both central passes for its high band. PE-Core Small and the optional Smaug model need 0.80. A strong reading needs agreement across the required models and can be downgraded for contradictory crops. A possible result can include weaker support or disagreement. The interface explains the reason.
4. A separate [shape check](../src/visual.ts) looks for a bright, concave four-point mark in the lower-right corner. It checks light tips and darker diagonal shoulders. Shapes are easy to add, crop or imitate. A match changes no result.
5. Extended mode includes Smaug. A third model can still share biases with the first two. On the same 250 stills, it reduced the number of flagged generated images from 109 to 86 and the number of flagged reference photos from two to zero. Flags include signed results, strong signals and possible signals. See the [paired runs](../public/trials.txt).

A score of 90 is a model output on a 0–100 scale. There is no basis for interpreting it as a 90% probability of AI authorship.

## Comparing two photos

Both files get independent checks. The same SHA-256 means the bytes match. Different fingerprints alone do not say which file came first. Re-encoding can remove a signed record while leaving a picture visibly unchanged.

For images of matching proportions, the [difference view](../src/differences.ts) compares opaque previews with a 512-pixel long edge. It averages the absolute differences between corresponding red, green and blue channels on a 0–255 scale. The displayed map multiplies each difference by six and clips at 255. The reported mean uses the original differences. The view tolerates about one pixel of aspect-ratio rounding and skips mismatched shapes. It cannot compensate for crops or camera movement. Compression, color conversion and resizing can all light up the map.

### Can one JPEG export reproduce the other file?

[The export test](../src/jpeg.ts) requires matching proportions and different fingerprints. For each direction the target must be a JPEG no larger than the source in either dimension and at most 12.6 megapixels. The browser rechecks both inputs, draws the source on white at the target dimensions, and asks its JPEG encoder for qualities 75, 80, 85, 90, 92 and 95. A match requires the entire byte sequence to agree. Testing stops on the first match. Metadata, drawing, scaling and the browser encoder can all affect the result.

The separate **Simulate a JPEG save** action inspects a newly encoded, in-memory copy at quality 75. Above 12.6 megapixels, this action reduces the long edge to 2,048 pixels. The tested copy has its own fingerprint and receives a fresh inspection. The signature on a source file does not carry forward.

### Check a report against a file

[Report matching](../src/match.ts) extracts fingerprints from supported JSON reports up to 1 MiB and hashes one selected file up to 150 MiB locally. A comparison lists both picture fingerprints. An extracted frame or temporary JPEG also identifies its parent media. A region report identifies the full source file. No report is signed by FrameAssay. Anyone can change a value in the JSON.

## Video evidence

The [sampler](../src/sample.ts) partitions a clip into up to six intervals, or twelve in the longer check. It looks at up to three moments per interval. Selection favors visual detail and changes from the preceding scene, before any classifier runs. A chosen frame has at most 1,280 pixels along its long side. Similar frames count once in the clip decision. Timestamps refer to requested playback times. Exact decoded frames can vary between browsers.

The decision needs at least two usable distinct samples and usable results for at least two thirds of the distinct set. A repeated strong signal requires strong responses on at least 60% of those distinct samples, at least two strong samples and no low reading. A single unusual frame cannot label an entire scene. Brief inserts and edits outside sampled areas may be missed. The app performs no audio or temporal deepfake analysis.

## How we tested the new photo check

We used two separate batches. The [initial test of rule 1.4](../evaluation/check-07/initial.txt) found 195 of 300 GPT Image 2 files, including possible signals. After studying the misses we developed rule 1.5. The same 300 images are now development examples. They cannot give an independent estimate of the final photo rule.

**Rule 1.5** adds one Standard photo check to the rules below. It keeps the lower of the original and compressed readings at each location. Reject unstable views, discard duplicate crop rectangles and rank the remaining regions. At least one must reach 0.85 and a different region must reach 0.50. The two regions can be off-center. The check cannot activate on one high crop, on a video frame without side views, or after a large change in a central reading. Because a single model supplies both scores, this only adds a possible signal. It does not identify a generator.

We fixed this check before scoring a [second batch](../evaluation/check-07/follow-up.json) with 200 GPT Image 2 images and 200 reference photos. We used the same selection process with seed 70722 and excluded the first batch too. Each file has readings for the released baseline, the intermediate rule and the current rule. The [browser repeat](../evaluation/check-07/follow-up-browser.jsonl) covers the first 30 GPT and ten COCO images. See the bottom of [the results](../public/field.txt) for this comparison.

The tradeoff is visible in the [older JPEG experiment](../public/trials.txt). On 125 recompressed generated images, the previous release flagged 90 and the current release flags 105. Among the 125 reference JPEG copies, false alarms rose from two to three. These are development files. A tentative signal is a reason to find the original or check another source.

## What changed in rule 1.4

The [policy](../src/policy.ts) adds two ways to surface **possible** signals when a stronger conclusion would be unjustified. There are no new model weights. For each view we use the lower reading from the original and the temporary JPEG. A signal must survive both passes. Quality checks and strong disagreements between crops take priority.

* **Photos.** With two stable side views, look for a central Community Forensics reading of at least 0.70, side readings of at least 0.80 and 0.50 in either order and PE-Core support of at least 0.20. Alternatively a center of at least 0.95 needs a side at 0.90 or PE-Core at 0.25. Extended rejects these two paths when any central minimum is 0.20 or lower or a side changes by more than 0.25. These are overlapping views. They cannot locate an edit.
* **Standard video.** After removing repeats, require at least four distinct samples. At least half must still score 0.95 or higher on Community Forensics. At least two thirds must reach 0.85, with evidence in both halves of the clip. At least half the total must also have PE-Core support above 0.20 among those frames. Only stable frames with usable evidence qualify. Unusable frames remain in the denominator. Applying this fallback to longer Extended timelines also flagged a reference sports clip in development, so Extended keeps its stricter rule.

## Testing on new files

The [new source list](../evaluation/check-07/sources.json) includes 959 images and 236 clips. We froze the initial decision rules before scoring them. Video decisions are unchanged from that run. The current photo results on this set are a development replay. The 336 files from the previous release now count as development data. We exclude exact duplicate bytes and source URLs across runs. Shared prompts, near-duplicates, training overlap and source-specific compression are still possible. Collection labels can be wrong. This test cannot rank FrameAssay against other services.

We sorted paths within each collection, excluded earlier URLs and shuffled with Python seed 70601. Target counts were 480 COCO, 60 Nano Banana Pro, 300 GPT Image 2, 120 MidJourney, 20 Kinetics Mini, 70 DAVIS, 30 Pexels, 40 Veo 3.1, 40 Sora and 40 Pika 2.2. Each slot could try up to eight candidates from that collection, stepping by its target count. We limited downloads to 20 MiB per file. Four Veo slots and one Nano Banana slot had no usable download. We count a clip once, including when the model abstains.

For the larger run, Chrome 159 on Apple silicon decoded the media, selected the frames and crops, made JPEG copies and checked signed records. A local test harness passed the normalized tensors over loopback to ONNX Runtime 1.32.0 on CPU with the same locked weights. The app itself runs the models in the browser. We paired the original [0.6.0 decisions](https://github.com/jayantkjais/frameassay/blob/v0.6.0/src/policy.ts) and the new rule on identical readings. See [all outcomes by source](../public/field.txt).

We also ran 100 of those files through browser WebAssembly. We chose by file number, taking the first 60 GPT images, 12 COCO photos, two images from each remaining image group and four clips from each video group. All 100 browser reports were identical before and after changing the order of model execution. The [audit](../scripts/field.mjs) checks input hashes, timestamps, credentials, model readings and final decisions. One GPT photo (genq-0423.jpg) was inconclusive in the browser and possible with native inference. A change in one side reading was just above the 0.35 stability limit in the browser and just below it on CPU. The repeat runs add no independent examples.

To verify the stored results, run `node scripts/field.mjs`. To rerun the entire set in the browser after building, obtain the permitted files under their recorded names and run the following command. Browser and CPU scores can differ slightly.

```sh
node scripts/benchmark.mjs /path/to/media /path/to/browser.jsonl evaluation/check-07/sources.json
node scripts/benchmark.mjs /path/to/media /path/to/follow-up.jsonl evaluation/check-07/follow-up.json
```

## What changed in rule 1.3

**Photos.** Take the lower response to the original and JPEG at each of three locations. Reject this new source of evidence if a pair moves by more than 35 points. Two locations must reach 90 and the remaining one must reach 80. In Extended, if a model is consistently low, all three locations must reach 90. This can retain a possible warning when the models disagree. It cannot produce a strong verdict. The two-model and three-model checks keep their existing tests for agreement, failed measurements and contradictory side views.

**Clips.** Keep the earlier decision when enough distinct frames already agree. For an otherwise unresolved timeline, require at least four distinct frames, no low verdict and stable responses before and after compression. The first model has to reach 95 on both passes for at least two thirds of the distinct frames, with hits in both halves of the video. On at least half of all distinct frames, that same high response needs a second model above 20 on both passes. A score above 20 only rules out consistently low support at those moments. It does not imply that the second model found AI.

**Lite.** The same single model checks three photo regions or up to six video frames. It requires the high response in both halves and at least 80% of all distinct frames for a video flag. Neither repeated frames nor overlapping crops count as independent model votes. A pixel verdict in Lite can be possible at most. A verified signed declaration is separate. Decoding and model execution still need memory. Use History only to skip pixel models entirely.

The published [decision code](../src/policy.ts) implements these rules. We chose thresholds using the earlier development files. A stricter rule can lower both false alarms and detection rates.

## Earlier 336-file mode comparison

The [previous manifest](../evaluation/check-06/sources.json) lists 240 stills and 96 videos. All file hashes and source URLs differ from the 108 pilot files, the 326 development files and the twelve-file follow-up. The source collections are familiar. Similar scenes, shared prompts or training overlap are possible. The test does not represent a random sample of social media.

We used the same pinned collection revisions as the earlier checks. We sampled 120 COCO images, 40 each from the MidJourney, Nano Banana Pro and GPT Image 2 collections, 48 Kinetics Mini clips and 16 each from the Veo 3.1, Sora and Pika 2.2 collections. The downloader shuffled candidates within each group with Python seed 60503. It tried another candidate from the same group when a download failed, was too large or duplicated an existing file. The manifest identifies exactly which bytes were used. Dataset labels are reference labels, not independently verified provenance.

We ran Chrome on Apple silicon using the local server with cross-origin isolation, retaining the inspection worker between files to reuse the loaded models. We collected model responses with the 0.5.0 worker before scoring the new rules. The only worker change in 0.6.0 selects one existing model for Lite. The weights, image processing and video sampling are unchanged. Each picture was measured once with all three models. Each video was measured twice because six and twelve intervals can pick different moments. Standard photo decisions use the first two models. Lite uses the first model on photos and the shorter video run. We count each original file once per mode, including inconclusive results.

Run `node scripts/validation.mjs` to verify the archive and regenerate the counts in memory. The [table by source](../public/validation.txt) includes the earlier decisions on those same inputs. To measure from scratch, place each source file under its manifest name after checking the hash. Use separate paths for each mode.

```sh
node scripts/benchmark.mjs /path/to/media /path/to/standard.jsonl evaluation/check-06/sources.json
EXTENDED=1 node scripts/benchmark.mjs /path/to/media /path/to/extended.jsonl evaluation/check-06/sources.json
LITE=1 node scripts/benchmark.mjs /path/to/media /path/to/lite.jsonl evaluation/check-06/sources.json
```

We also [ran Lite independently](../evaluation/check-06/lite.jsonl) on the first file in each of the eight collections. All eight results matched the shared readings exactly, including the frame times and the JPEG checks. This is a check of the replay method. These eight files do not increase the sample count.

On Extended photos with a changed verdict the app shows what Standard would have concluded from the first two models. The output keeps the Extended decision. Neither selector searches for the most alarming answer. For video the two timelines may sample different moments, so a Standard verdict cannot be inferred from the Extended run.

## How we checked rule 1.2

Two details of the decision changed. These changes affect still images, including JPEG copies. The video sampling rule and the model weights are unchanged.

- A high central reading from Community Forensics now becomes inconclusive if both side views score at most 0.20 on both passes. The previous rule applied this safeguard only to strong results. This removed a false alarm on a JPEG copy and also lost a correct flag.
- In Extended mode, two stable high readings can support a **possible** result when one comes from Community Forensics. The other model must stay above 0.20 on both passes, both side views must reach 0.80 on both passes, and the usual compression stability checks still apply. This path cannot give a strong result.

The original 902 checks stay in the repository with their original decisions. The replay checks all three raw file digests and reconstructs the previous pipeline fingerprint before applying the new rule. Changing a model, decoder, dependency or trust list invalidates that comparison. We used these examples during development, so the old holdout is now a regression set.

Seven outcomes changed. We ran the browser again from the original media for all seven, including re-encoding the two JPEGs. All seven produced the same measurements as before. The five additional possible flags were genp-15, genp-21, genp-41, genq-42 and genq-49. The withheld JPEG flags were coco-12 and genp-05.

The [seven fresh checks](../evaluation/check-05/) are in the two files beginning with `changed-`. Run `npm test` to compare their source fingerprints, analyzed bytes, model responses and decisions with the replay.

## Twelve-file follow-up on rule 1.2

With rule 1.2, Standard flagged four of six new generated images. Extended flagged two and left four inconclusive. Neither mode flagged any of the six new reference photos. Replaying rule 1.3 retains both of the disputed warnings in Extended. These twelve examples informed the change. This small check uses familiar datasets and cannot predict performance on other sources.

We fixed rule 1.2 before sampling six COCO 2017 reference photos and six Nano Banana Pro generated images. We excluded URLs seen in the pilot and regression sets and checked the file hashes for overlap. We drew from sorted paths at the recorded dataset revisions using Python's `random.Random(5027)`, COCO first. Neither near-duplicates nor model training overlap can be ruled out. The test covers stills only.

[Sources and labels](../evaluation/check-05/sources.json) · [Standard readings](../evaluation/check-05/standard.jsonl) · [Extended readings](../evaluation/check-05/extended.jsonl)

To rerun, save the twelve sources under the names in the manifest and run both checks from a source build. Use fresh output paths.

```sh
WEB_RUNTIME=1 node scripts/benchmark.mjs /path/to/media /path/to/new-standard.jsonl evaluation/check-05/sources.json
WEB_RUNTIME=1 EXTENDED=1 node scripts/benchmark.mjs /path/to/media /path/to/new-extended.jsonl evaluation/check-05/sources.json
```

## Repeat the measurement

Use the [source build](../README.md#build-from-source) with Chrome installed. Run the following from the repository root.

```sh
npm run test:results
```

This replays decisions from every stored response and validates report digests, rule version, the measurement pipeline fingerprint and absence of exact duplicate files across the development and evaluation sets. It also checks the text and JSON summaries. This step does not run inference.

To rerun inference, obtain the samples you are permitted to use from the URLs in [holdout.json](../evaluation/holdout.json) under the recorded names. Source-specific terms apply. Media for these 326 files is excluded from the release. Keep the files and fresh output outside the repository.

```sh
WEB_RUNTIME=1 node scripts/benchmark.mjs /path/to/media /path/to/fresh.jsonl evaluation/holdout.json
WEB_RUNTIME=1 EXTENDED=1 node scripts/benchmark.mjs /path/to/media /path/to/extended.jsonl evaluation/holdout.json
WEB_RUNTIME=1 RESAVE_75=1 node scripts/benchmark.mjs /path/to/media /path/to/jpeg75.jsonl evaluation/holdout.json
node scripts/results.mjs /path/to/fresh.jsonl
node scripts/compare-modes.mjs /path/to/fresh.jsonl /path/to/extended.jsonl /path/to/jpeg75.jsonl
```

The [standard](../evaluation/standard.jsonl) and [extended](../evaluation/extended.jsonl) runs each use 326 sources. The [JPEG run](../evaluation/jpeg75.jsonl) checks only the 250 stills. Chrome drew each on white at its original oriented dimensions and encoded a new JPEG at quality 75. The paired analysis checks the source digests, dimensions, run settings and environment before comparing. The copies are related observations. Treating them as independent examples would overstate the sample size.

The model pipeline used [this dependency lock](../evaluation/measured-lock.json). The fingerprint code allows only a changed root release version when comparing that lock to the installed release. Model, dependency or inference changes require fresh measurements.

The browser receives anonymous bytes. The runner checks the listed SHA-256 hash before each file and the returned fingerprint afterward. All rows for a run must use the same pipeline and mode. To retry with different settings, choose a new output path. The run can be resumed from complete rows if interrupted. The pilot manifest is [files.json](../evaluation/files.json).

The [full results](../public/evaluation.txt) show which source collections were used. Each source label describes an example as supplied. It is possible for labels to be wrong or scenes to recur. The stored files now serve as development cases. It cannot estimate a particular viewer’s odds, reliably attribute an unknown generator, or rank the tool against another platform.

## Responsible use

If two checks conflict, ask for the original and verify the context. Seek independent evidence for any consequential decision. Reports are unsigned summaries. A report can be edited. A digest matches file bytes, and cannot authenticate a story or a report.

## Memory on a small screen

Lite first checks the signed record in a separate worker. For a trusted declaration of AI generation or editing, it stops there. You can still start a full check. Otherwise the worker releases its resources before pixel analysis, which uses the same file digest and signed result. Failure to read the record does not count as evidence of AI.

For multi-model checks the worker now runs each model across all sampled frames and releases its session before loading the next. The same frames and crop coordinates are reused. The browser re-encodes temporary JPEGs to avoid a second full stack of frame bitmaps. A worker still has to hold the sampled frames, and releasing a session does not guarantee an immediate drop in process memory.

We ran two comparisons against 0.6.0, reversing version order for the second pass. Values below are sampled peak renderer RSS in MiB, including browser overhead. The stress file is a 124.5 MiB MP4 with 110 MiB of container padding to stress file reading without increasing the number of frames. It represents one clip.

| File | 0.6 first / second | 0.7 first / second |
| --- | ---: | ---: |
| Standard, study photo | 866 / 759 | 685 / 696 |
| Standard, leopard video | 747 / 757 | 655 / 695 |
| Lite, eagle with signed AI declaration | 624 / 705 | 227 / 232 |
| Lite, study photo | 698 / 701 | 683 / 710 |
| Lite, leopard video | 797 / 786 | 767 / 760 |
| Lite, padded video | 809 / 722 | 732 / 822 |

The clearest saving comes from skipping inference altogether. Standard used less memory in both rounds on these two examples. In Lite, the unsigned photo and padded video had no consistent improvement. Smaller peaks in both runs of one short clip do not establish a general video improvement. We also tried splitting inference into four stages. The results varied and some readings shifted, so that experiment stays out of the app.

### Earlier comparison across modes

For pixel analysis, Lite downloads one 43.8 MB model. The first web check also needs the local inference and signature runtimes. Downloads, browser memory and total device memory are different measurements.

| File and mode | Peak renderer RSS, first run | Peak renderer RSS, second run |
| --- | ---: | ---: |
| Study photo, Lite | 588 MiB | 719 MiB |
| Study photo, Standard | 864 MiB | 865 MiB |
| Study photo, Extended | 989 MiB | 1,077 MiB |
| Leopard video, Lite | 687 MiB | 787 MiB |
| Leopard video, Standard | 735 MiB | 955 MiB |

Run `node scripts/profile-memory.mjs 2` after building. We started a fresh Chrome 159 instance for each check on Apple silicon with a 375 × 667 touch viewport and reversed mode order on the second pass. We used the single-threaded web configuration. The script polls renderer resident memory roughly every 150 ms and takes the largest individual renderer reading, including idle overhead. It can miss short peaks, includes shared pages and excludes other browser processes. Two example files on a Mac cannot establish a phone RAM requirement. Real devices, large files, different codecs and other tabs can change the outcome.

A separate [small-patch experiment](../experiments/patches/README.md) tried to avoid the neural weights entirely. It missed all 120 generated images at its chosen threshold. It is excluded from the app.

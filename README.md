# <a href="https://jayantkjais.github.io/frameassay/"><img src="public/mark.svg" width="35" align="absmiddle" alt=""></a> FrameAssay

FrameAssay is a browser-based **AI image and video detector**. Read what a file says about its origin, inspect the pixels and check a signature without uploading your media. A model can miss AI or flag a real photo.

[![Open FrameAssay](docs/open.svg)](https://jayantkjais.github.io/frameassay/) [![Inspect a video](docs/example.svg)](https://jayantkjais.github.io/frameassay/?example=leopard) [![Offline ZIP](docs/offline.svg)](https://github.com/jayantkjais/frameassay/releases/latest)

[Detection rates and false alarms](#how-well-did-it-work) · [How it works](docs/method.md) · [Reproduce the tests](evaluation/check-09/)

<a href="https://jayantkjais.github.io/frameassay/">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/phone-preview.jpg">
    <img src="docs/web-preview.jpg" width="100%" alt="FrameAssay with a movable lens over a fox photograph, a file picker and five example files.">
  </picture>
</a>

**Start with a sample.** Select a thumbnail or use the left and right arrow keys. In a photo, turn on the magnifier and drag it or move it with the arrow keys. Choose **View report** to see recorded results without downloading the models. Choose **Run on this device** to repeat the check yourself.

## What if the file and the model disagree?

**Quick** reads metadata first, then checks three regions in a photo or four pairs of video frames. Both classifiers ship with the page. Choosing a file triggers no separate model download.

An AI generation tag stays visible even when the pixels look ordinary. It is editable. Select **Verify signature** to check whether a trusted issuer backs the claim. A signed edit and a signed generation are different findings. Missing metadata tells you very little about an image that has been shared or resaved.

[![An eagle image with a generation tag, three sampled areas and a separate option to verify the signature](docs/quick-report.jpg)](https://jayantkjais.github.io/frameassay/?example=eagle)

FrameAssay does not read proprietary SynthID watermarks. See the verification guidance from [Google](https://support.google.com/gemini/answer/16722517?hl=en) and [OpenAI](https://help.openai.com/en/articles/8912793-c2pa-in-chatgpt-images).

## Try the same picture twice

[Open the river eagle comparison](https://jayantkjais.github.io/frameassay/?example=eagle&compare=jpeg). The original PNG carries a verified Google record declaring AI generation. Save the picture as a JPEG and it looks almost identical. In this copy the signed history is gone. **The pixel models alone are inconclusive on both.**

Drag the divider or use the arrow keys on the slider. **Show differences** brightens the changes left by compression. Open either report to inspect the scores. Choose **Test JPEG export**. FrameAssay tries to reproduce the copy, byte for byte. On Chrome 159 for macOS, setting 75 reproduced all 172,183 bytes of this example. Another encoder can give different bytes.

**With your own picture**, choose **Compare a copy** to check a second file, or **Simulate a JPEG save** after a fresh full-image check to see what survives compression. **Save comparison** keeps both results in one report. An exact match shows one possible way to make the copy. It cannot prove the order of events or transfer the signature.

[![Two eagle images and their independent results, with a draggable divider.](docs/comparison.jpg)](https://jayantkjais.github.io/frameassay/?example=eagle&compare=jpeg)

## Inspect a moment in a video

[Try the snow leopard](https://jayantkjais.github.io/frameassay/?example=leopard). Select a frame to see its readings or use **Next signal** to move between flagged moments. One frame gives a strong signal, but the full sample only reaches “possible.” The last two frames are similar enough that they count once. Pause at another moment and choose **Inspect current video frame** to check it separately.

[![Snow leopard clip with the six sampled moments and two model readings at the selected time.](docs/video-review.jpg)](https://jayantkjais.github.io/frameassay/?example=leopard)

<details>
<summary><strong>Phone previews</strong> · File picker, signed photo and video timeline</summary>

<p>
  <a href="https://jayantkjais.github.io/frameassay/"><img src="docs/phone-preview.jpg" width="31%" alt="File chooser on a small screen"></a>
  <a href="https://jayantkjais.github.io/frameassay/?example=eagle"><img src="docs/phone-credential.jpg" width="31%" alt="Reading a signed record on a phone"></a>
  <a href="https://jayantkjais.github.io/frameassay/?example=leopard"><img src="docs/mobile-report.jpg" width="31%" alt="Reviewing video frames on a phone"></a>
</p>

These previews use a 390-pixel mobile viewport in Chrome with touch and dark mode enabled.

</details>

## Check your own file

Choose, paste or drop a file to start Quick. Open **Check method** before selecting a file to change modes. The table shows additional downloads after the page loads.

| Mode | When to use it | First web download |
| --- | --- | --- |
| Quick | Default. Read source tags and look for unusual texture or movement. Save a text summary. | None |
| Standard | Two models check a photo or up to six video frames, alongside signed history. | About 116 MB |
| Lite | Read signed history first. If a trusted record declares AI use, skip the pixel model. Otherwise check three photo regions or up to six frames. | Up to 69 MB |
| Extended | Cross-check a photo with a third model or sample up to twelve video frames. More checks can still miss AI. | About 297 MB for photos or 116 MB for video |
| History only | Read a signed record without loading the pixel models. Missing records leave the origin open. WebM needs a frame check. | About 10 MB |

In Standard or Extended, select a model name to see which part of a picture it examined. A short video edit can fall between samples. The app does not analyze voices, identify people or reconstruct the entire sequence.

For a full inspection, **Save report** prepares a printable HTML file or JSON data without the source media or its filename. A file fingerprint can still identify a matching copy.

Built-in examples start with **recorded results**. Choose **Run on this device** to repeat the check from the original bytes. Every file you select, drop or paste goes through a fresh check.

Use a current browser with WebAssembly, workers and canvas support. Quick accepts photos up to 13 MP and video up to 1080p. In Standard, still JPEG, PNG and WebP files can be up to 20 MiB and 32 megapixels. MP4, MOV and WebM clips can be up to 150 MiB, 10 minutes and 16 megapixels per frame. Codec support varies by browser. The signature reader skips WebM.

## Does this report belong to this file?

[Match a report](https://jayantkjais.github.io/frameassay/?match=report) with a local file. Drop a FrameAssay JSON report and the file together. The browser computes the file’s SHA-256 and tells you which listed fingerprint matches, including either side of a comparison. This works without loading the models. A report is editable, so rerun the check if you need to verify its conclusions.

## How well did it work?

**Model estimates can be wrong.** FrameAssay cannot confirm AI use from pixels or prove that a file is authentic.

### Quick on 1,350 new files

| Media | Previous lightweight detector | Quick | False alarms with Quick |
| --- | ---: | ---: | ---: |
| Generated images | 199/580 (34.3%) | **347/580 (59.8%)** | 5/580 reference photos |
| GPT Image 2 subset | 134/400 (33.5%) | **204/400 (51.0%)** | — |
| Generated videos | 49/140 (35.0%) | **78/140 (55.7%)** | 2/50 reference videos |

The previous detector flagged one reference photo and no reference videos. Quick caught more generated files at the cost of more false alarms. After resizing and JPEG compression it caught just 83 of 580 generated images. A weak signal counts as a miss. Neither detector received credit for metadata.

[Results by generator](public/quick-results.txt) · [Training, sampling and caveats](evaluation/check-09/)

### Standard and experimental texture checks in 0.8

These tests use different files. In a 465-file test, Standard flagged **95 of 120 generated images** and **61 of 84 generated clips**, including tentative signals. It also flagged one of 180 reference photos and one of 81 reference clips. A second model now suggests reviewing some inconclusive results. It found 18 more generated pictures and seven more generated clips, alongside five reference pictures and two reference clips. These suggestions leave the verdict unchanged.

[Try the experimental texture check](https://jayantkjais.github.io/frameassay/compact.html) if the full models use too much memory. Its two classifiers fit into 51 KB. On 5,109 files including the subset above, it caught only **34.8% of generated images** and **32.6% of generated clips**. Use Standard when possible.

[Results by generator and compression](public/trace-results.txt) · [Sampling, training and memory measurements](evaluation/check-08/)

### Earlier tests of the Standard rule

On a separate test of **200 GPT Image 2 images**, Standard flagged **161 (80.5%)**. Version 0.6.0 flagged **135 (67.5%)** on the same files. The new checks found more patterns to investigate. **All 26 additional flags were possible signals.** The number of strong signals stayed at 63. Of the 39 remaining images, 34 were inconclusive and five showed low signals.

| Test | 0.6.0 flagged | 0.7.0 flagged | Strong or signed in 0.7.0 |
| --- | ---: | ---: | ---: |
| GPT Image 2 | 135 / 200 | 161 / 200 | 63 / 200 |
| Reference photos | 0 / 200 | 0 / 200 | 0 / 200 |
| Generated clips | 94 / 116 | 97 / 116 | 51 / 116 |
| Recorded clips | 0 / 120 | 0 / 120 | 0 / 120 |

These are flag rates. A possible signal is a reason to check the source, and a low signal cannot establish authenticity. We include every file in the denominator. On an earlier test of 125 **recompressed reference photos**, false alarms rose from two to three. Use the original when you can.

We tested 1,595 distinct files in two batches. The first included 959 images and 236 videos. We used those images to improve the rule, so the photo rows above use only the 400 new images in the second batch. We fixed the video rule before the first batch. Each clip counts once. All files came from familiar collections. The results cannot predict performance on every generator or on posts from social media.

Chrome decoded the files. Native ONNX Runtime scored them on CPU. We repeated 140 checks with the browser engine and got the same verdict on 139, including all 40 repeats from the second batch. [See the results by source and uncertainty intervals](public/field.txt) · [Read how we tested](docs/method.md#testing-on-new-files) · [Compare modes](public/validation.txt)

### Why did Extended miss two extra photos?

In the [original six-photo check](docs/method.md#twelve-file-follow-up-on-rule-12), the third model disagreed with evidence from other areas of the picture. The old Extended rule flagged two generated images where Standard flagged four. Rule 1.3 checks whether the response persists in three regions before and after compression. **Both modes now flag four of the six.** These files helped shape the rule, so the table above uses separate files.

### Can I run it on a phone?

Start with **Quick**. In ten desktop Chrome tests with a phone-sized viewport, checks took 77–873 ms after page load. The highest sampled renderer memory was 265 MB. [These measurements](evaluation/check-09/renderer.jsonl) do not establish a memory limit on a real phone.

For a signature check first, choose **Lite**. For a trusted signed declaration of AI generation or editing, it skips the pixel model. **History only** skips all pixel checks, even when the file has no record.

Standard now releases one model before loading the next. In two Chrome runs at a 375 × 667 touch viewport, the study photo peaked at 685 and 696 MiB, down from 866 and 759 MiB. The leopard clip peaked at 655 and 695 MiB, down from 747 and 757 MiB. These are desktop renderer measurements. Real phones, files and browser limits vary. [See the memory tests](docs/method.md#memory-on-a-small-screen).

## Run offline

[Release notes](https://github.com/jayantkjais/frameassay/releases/tag/v0.9.0) · [ZIP checksum](https://github.com/jayantkjais/frameassay/releases/download/v0.9.0/frameassay-0.9.0.zip.sha256)


[Download the portable ZIP](https://github.com/jayantkjais/frameassay/releases/latest), extract it, and open **Open FrameAssay.command** on macOS or **Open FrameAssay.cmd** on Windows. Use the file named `frameassay-0.9.0.zip` for this release. GitHub’s automatic source archives omit the models.

The launchers require Python 3.9 or later. You can also start it in the extracted directory on Linux, Windows or macOS.

```sh
python3 -I -B serve.py --open
```

Leave the terminal open while you work. Press Ctrl+C to stop. The server binds only to the local computer. No account, API key or third-party Python package is required.

The web app remembers a theme preference and can cache verified model files. Open **Privacy** to remove that cache. It keeps no media library. See the [privacy notes](docs/privacy.md) and [model and media licenses](docs/NOTICE.md).

## Build from source

Use Node.js 22.18 or newer. npm installs the tools. The model command fetches pinned weights from Hugging Face and checks their digests. After the build the app works offline.

```sh
npm ci --ignore-scripts --no-bin-links
npm run models
npm run check
npm test
python3 -B -m unittest discover -s tests
npm run test:results
npm run build
python3 -I -B serve.py --open
```

With Chrome installed, run `npm run test:browser`, `npm run test:lite` and `npm run test:web`. Set `CHROME_BIN` to an alternate executable or `EXTENDED=1` to include the larger model and additional video samples. Run `python3 -I -B scripts/package.py .artifacts` to build a portable ZIP.

[MIT](LICENSE) for FrameAssay code and artwork. Models, examples, trust lists and dependencies retain their [respective licenses](docs/NOTICE.md).

Read the [contribution guide](CONTRIBUTING.md) for reproducible bug reports and release checks.

Made by [Jayant Jaiswal](https://github.com/jayantkjais).

# <a href="https://jayantkjais.github.io/frameassay/"><img src="public/mark.svg" width="35" align="absmiddle" alt=""></a> FrameAssay

Check a photo or video for signs of AI generation in your browser. FrameAssay reads signed **Content Credentials (C2PA)**, compares pixel patterns before and after compression, and lets you jump to individual video frames. Your files stay on your device.

[**Open FrameAssay**](https://jayantkjais.github.io/frameassay/) · [Try a signed photo](https://jayantkjais.github.io/frameassay/?example=eagle) · [Inspect a video](https://jayantkjais.github.io/frameassay/?example=leopard) · [Download offline ZIP](https://github.com/jayantkjais/frameassay/releases/download/v0.6.0/frameassay-0.6.0.zip) · [Test results](#how-well-did-it-work)

<a href="https://jayantkjais.github.io/frameassay/">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/phone-preview.jpg">
    <img src="docs/web-preview.jpg" width="100%" alt="FrameAssay with a movable lens over a fox photograph, a file picker and five example files.">
  </picture>
</a>

**Start with a sample.** Select a thumbnail or use the left and right arrow keys. In a photo, turn on the magnifier and drag it or move it with the arrow keys. Choose **View report** to see recorded results without downloading the models. Choose **Run on this device** to repeat the check yourself.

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

Choose a check before you select, paste or drop your file. On a mobile connection, check the first download size. These are the tools downloaded to your device.

| Mode | When to use it | First web download |
| --- | --- | --- |
| Standard | Start here. Two models check a photo or up to six video frames, alongside signed history. | About 116 MB |
| Lite | On a limited connection, check three photo regions or up to six frames with one model. Pixel findings are tentative. | About 69 MB |
| Extended | Cross-check a photo with a third model or sample up to twelve video frames. More checks can still miss AI. | About 297 MB for photos or 116 MB for video |
| History only | Read a signed record without loading the pixel models. Missing records leave the origin open. WebM needs a frame check. | About 10 MB |

Select a model name to see which part of a picture it examined. A short video edit can fall between samples. The app does not analyze voices, identify people or evaluate motion.

**Save report** prepares a printable HTML file or JSON data without the source media or its filename. A file fingerprint can still identify a matching copy.

Built-in examples start with **recorded results**. Choose **Run on this device** to repeat the check from the original bytes. Every file you select, drop or paste goes through a fresh check.

Use a current browser with WebAssembly, workers and canvas support. Still JPEG, PNG and WebP files can be up to 20 MiB and 32 megapixels. MP4, MOV and WebM clips can be up to 150 MiB, 10 minutes and 16 megapixels per frame. Codec support varies by browser. The signature reader skips WebM.

## Does this report belong to this file?

[Match a report](https://jayantkjais.github.io/frameassay/?match=report) with a local file. Drop a FrameAssay JSON report and the file together. The browser computes the file’s SHA-256 and tells you which listed fingerprint matches, including either side of a comparison. This works without loading the models. A report is editable, so rerun the check if you need to verify its conclusions.

## How well did it work?

We checked 336 new files, counting each file once per mode. The table includes signed AI records, strong signals and **possible** signals. A flag on a reference file is a potential false alarm. Inconclusive files stay in the totals.

| Mode | Generated photos flagged | Reference photos flagged | Generated clips flagged | Recordings flagged |
| --- | ---: | ---: | ---: | ---: |
| Standard 0.5 | 95 / 120 | 0 / 120 | 34 / 48 | 0 / 48 |
| Standard 0.6 | 95 / 120 | 0 / 120 | 41 / 48 | 0 / 48 |
| Extended 0.5 | 73 / 120 | 0 / 120 | 33 / 48 | 0 / 48 |
| Extended 0.6 | 84 / 120 | 0 / 120 | 40 / 48 | 0 / 48 |
| Lite 0.6 | 85 / 120 | 0 / 120 | 41 / 48 | 0 / 48 |

The extra detections in Standard and Extended were **tentative**. The stronger evidence counts stayed the same. More samples can expose disagreement. Extended checks a third photo model or different video moments, so it can flag fewer files than Standard.

The files are distinct from our development set but come from familiar collections. Their labels can be wrong. A model might have seen related content during training. Low readings cannot prove camera origin, and a video result covers sampled frames only. [See the results by source](public/validation.txt) · [Inspect the method and files](docs/method.md#testing-on-new-files)

### Why did Extended miss two extra photos?

In the [original six-photo check](docs/method.md#twelve-file-follow-up-on-rule-12), the third model disagreed with evidence from other areas of the picture. The old Extended rule flagged two generated images where Standard flagged four. Rule 1.3 checks whether the response persists in three regions before and after compression. **Both modes now flag four of the six.** These files helped shape the rule, so the table above uses separate files.

### Can I run it on a phone?

Try Lite first if you have limited memory or data. Its single 44 MB model checks one region or moment at a time. A high reading from that model can only produce a possible pixel signal. The web download includes additional software, and analysis needs more memory than the download size.

In two desktop Chrome runs using a phone viewport, Lite peaked at 588–719 MiB for one photo and 687–787 MiB for one video. Those readings include browser overhead. Physical phone requirements remain unverified. [Memory checks](docs/method.md#memory-on-a-small-screen) · [What happened when we removed all neural weights](experiments/patches/README.md)

### Earlier tests

On the 326 files used during development, Standard flagged 97 of 125 generated pictures and 30 of 36 generated clips. It flagged two reference pictures, one with a strong signal. [Development data](public/evaluation.txt) · [Paired tests and JPEG copies](public/trials.txt)

## Run offline

[Release notes](https://github.com/jayantkjais/frameassay/releases/tag/v0.6.0) · [ZIP checksum](https://github.com/jayantkjais/frameassay/releases/download/v0.6.0/frameassay-0.6.0.zip.sha256)


[Download the portable ZIP](https://github.com/jayantkjais/frameassay/releases/latest), extract it, and open **Open FrameAssay.command** on macOS or **Open FrameAssay.cmd** on Windows. Use the file named `frameassay-0.6.0.zip` for this release. GitHub’s automatic source archives omit the models.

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

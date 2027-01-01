# <a href="https://jayantkjais.github.io/frameassay/"><img src="public/mark.svg" width="35" align="absmiddle" alt=""></a> FrameAssay

Check a photo or video for signs of AI generation **without uploading it**. FrameAssay reads signed Content Credentials (C2PA), checks pixels with local models and shows which video frames triggered a result.

**[Check a file](https://jayantkjais.github.io/frameassay/)** · [Try a video](https://jayantkjais.github.io/frameassay/?example=leopard) · [Download the offline app](https://github.com/jayantkjais/frameassay/releases/latest) · [Test results](#how-well-did-it-work)

<a href="https://jayantkjais.github.io/frameassay/">
  <picture>
    <source media="(max-width: 600px)" srcset="docs/phone-preview.jpg">
    <img src="docs/web-preview.jpg" width="100%" alt="FrameAssay with a movable lens over a fox photograph, a file picker and five example files.">
  </picture>
</a>

**Start with a sample.** Select a thumbnail or use the left and right arrow keys. In a photo, turn on the magnifier and drag it or move it with the arrow keys. Choose **Example report** to see recorded results without downloading the models. Choose **Run on this device** to repeat the check yourself.

## Try the same picture twice

[Open the river eagle comparison](https://jayantkjais.github.io/frameassay/?example=eagle&compare=jpeg). The original PNG carries a verified Google record declaring AI generation. Save the picture as a JPEG and it looks almost identical. In this copy the signed history is gone. **The pixel models alone are inconclusive on both.**

Drag the divider or use the arrow keys on the slider. **Show differences** brightens the changes left by compression. Open either report to inspect the scores. Choose **Test JPEG export**. FrameAssay tries to reproduce the copy, byte for byte. On Chrome 159 for macOS, setting 75 reproduced all 172,183 bytes of this example. Another encoder can give different bytes.

**With your own picture**, choose **Compare a copy** to check a second file, or **Simulate a JPEG save** after a fresh full-image check to see what survives compression. **Save comparison** keeps both results in one report. An exact match shows one possible way to make the copy. It cannot prove the order of events or transfer the signature.

[![Two eagle images and their independent results, with a draggable divider.](docs/comparison.jpg)](https://jayantkjais.github.io/frameassay/?example=eagle&compare=jpeg)

## Inspect a moment in a video

[Try the snow leopard](https://jayantkjais.github.io/frameassay/?example=leopard). Select a frame to see its readings. One frame gives a strong signal, but the full sample only reaches “possible.” The last two frames are similar enough that they count once. Pause at another moment and choose **Inspect current video frame** to check it separately.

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

- **Signed history only** reads embedded Content Credentials using local C2PA trust lists. On the web, this needs about 10 MB on first use. An absent signature leaves the origin open.
- **Full check** adds two image models. Each model sees the image and a temporary JPEG. Select a model name to see the area it examined. Standard mode downloads about 116 MB on first use, including the signature reader. An optional third photo model adds 181 MB.
- **Video** samples up to six still frames, or twelve in the longer check. A short edit can fall between them. Audio, biometric identity and motion are outside the test.
- **Save report** prepares a printable HTML file or JSON data without the source media or its filename. A file fingerprint can still identify a matching copy.

Built-in examples start with **recorded results**. Choose **Run on this device** to repeat the check from the original bytes. Every file you select, drop or paste goes through a fresh check.

Use a current browser with WebAssembly, workers and canvas support. Still JPEG, PNG and WebP files can be up to 20 MiB and 32 megapixels. MP4, MOV and WebM clips can be up to 150 MiB, 10 minutes and 16 megapixels per frame. Codec support varies by browser. The signature reader skips WebM.

## Does this report belong to this file?

[Match a report](https://jayantkjais.github.io/frameassay/?match=report) with a local file. Drop a FrameAssay JSON report and the file together. The browser computes the file’s SHA-256 and tells you which listed fingerprint matches, including either side of a comparison. This works without loading the models. A report is editable, so rerun the check if you need to verify its conclusions.

## How well did it work?

A high response can be wrong. **A low reading cannot prove camera origin.** The scores measure model responses. They cannot tell you the probability that someone used AI. FrameAssay cannot reliably attribute an arbitrary file to a generator, verify an invisible watermark or establish what happened in a scene.

| Standard check | Signed AI | Strong | Possible | Low | Inconclusive |
| --- | ---: | ---: | ---: | ---: | ---: |
| 125 generated images | 16 | 36 | 43 | 0 | 30 |
| 125 reference photos | 0 | 1 | 1 | 83 | 40 |
| 36 generated clips | 0 | 21 | 7 | 0 | 8 |
| 40 recorded clips | 0 | 0 | 0 | 22 | 18 |

Counting possible signals, FrameAssay flagged **95 of 125 generated images** and **28 of 36 generated clips**. Two reference photos triggered false alarms, including one strong signal. The result was inconclusive on 96 files. None of the 40 recorded clips triggered a positive, a sample too small to establish a zero false-alarm rate.

### What happens after a JPEG save?

We saved the same 250 stills as JPEGs in Chrome and ran fresh checks. All 16 signed results lost their readable credentials. One additional reference photo triggered a false alarm.

| Check on the same stills | Generated images flagged | Reference photos flagged |
| --- | ---: | ---: |
| Standard | 95 / 125 | 2 / 125 |
| Add a third model | 71 / 125 | 0 / 125 |
| Standard after a JPEG save | 89 / 125 | 3 / 125 |

The third model removed both false alarms here, but missed 24 more generated images. Sampling up to twelve video frames flagged 27 of 36 generated clips, one fewer than the standard six-frame check. These counts include possible signals.

The 902 checks cover **326 distinct source files** on one Mac. Labels come from the datasets. Model training overlap is unknown. [Compare both modes and JPEG copies](public/trials.txt) · [Standard results and timing](public/evaluation.txt) · [Repeat the tests](docs/method.md#repeat-the-measurement)

## Run offline

[Download the portable ZIP](https://github.com/jayantkjais/frameassay/releases/latest), extract it, and open **Open FrameAssay.command** on macOS or **Open FrameAssay.cmd** on Windows. Use the file named `frameassay-0.4.0.zip` for this release. GitHub’s automatic source archives omit the models.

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

With Chrome installed, run `npm run test:browser` and `npm run test:web`. Set `CHROME_BIN` to an alternate executable or `EXTENDED=1` to include the larger model and additional video samples. Run `python3 -I -B scripts/package.py .artifacts` to build a portable ZIP.

[MIT](LICENSE) for FrameAssay code and artwork. Models, examples, trust lists and dependencies retain their [respective licenses](docs/NOTICE.md).

Read the [contribution guide](CONTRIBUTING.md) for reproducible bug reports and release checks.

# <img src="public/mark.svg" width="35" align="absmiddle" alt=""> FrameAssay

Inspect a photo or video for signs of AI generation on your own computer. Check what a signed record says, see what the pixel models found and jump to the frames behind a result.

[Download the offline app](https://github.com/jayantkjais/frameassay/releases/latest) · [View the test results](public/evaluation.txt) · [How it works](docs/method.md) · [Phone preview](docs/mobile-report.jpg)

[![An AI-generated snow leopard clip. The selected frame gives a strong response, while the overall video has a more cautious result.](docs/video-review.jpg)](https://github.com/jayantkjais/frameassay/releases/latest)

## Try it in under a minute

Download **frameassay-0.1.0.zip** from Releases and extract the folder. This is the complete application, including all three models. The separate source archives require a build.

You need Python 3.9 or newer and a recent desktop browser with WebAssembly. The app was tested in Chrome on macOS. Open **Open FrameAssay.command** on macOS or **Open FrameAssay.cmd** on Windows. You can also run this command in the extracted folder.

```sh
python3 -I -B serve.py --open
```

The terminal prints a local address. Leave it open while you work and press Ctrl+C to stop. No account or API key is required.

1. Select the **river eagle** and choose **Check example**. The Google record declares AI generation. The pixel models alone give an inconclusive result on this file.
2. Select the **snow leopard**. Pick a thumbnail to jump to that moment. Choose **Inspect current video frame** to check a moment between samples.
3. Drop in your own original file. Click a model name to see what part of the picture it inspected. Check a smaller area separately if a particular detail concerns you.
4. **Save report** downloads a printable HTML file or structured JSON. Each includes a file fingerprint. Neither embeds the original media.

## What the results mean

A signed record describes what its issuer declared. A high model score is a clue that can be wrong. **A low score or missing credential cannot prove a file is real.** Get the original file and check its source before making decisions about another person.

| Standard check | Signed AI | Strong | Possible | Low | Inconclusive |
| --- | ---: | ---: | ---: | ---: | ---: |
| 125 generated images | 16 | 36 | 43 | 0 | 30 |
| 125 reference photos | 0 | 1 | 1 | 83 | 40 |
| 36 generated clips | 0 | 21 | 7 | 0 | 8 |
| 40 recorded clips | 0 | 0 | 0 | 22 | 18 |

Counting possible signals, FrameAssay flagged **95 of 125 generated images** and **28 of 36 generated clips**. Two reference photos triggered false alarms, including one strong signal. The result was inconclusive on 96 files. None of the 40 recorded clips triggered a positive, a sample too small to establish a zero false-alarm rate.

The 326 files have distinct hashes and use dataset labels. Model training overlap is unknown. The run measured standard mode on one Mac. See the [per-source results and timing](public/evaluation.txt), [raw responses](evaluation/standard.jsonl) and [reproduction guide](docs/method.md#repeat-the-measurement).

## Files and privacy

- Still JPEG, PNG or WebP up to 20 MiB and 32 megapixels. Animated images are excluded.
- Browser-decodable MP4, MOV or WebM up to 150 MiB, ten minutes and 16 megapixels per frame. Video checks sample still frames. Speech, identity and motion are outside their scope.
- Inspection runs locally. The app stores the theme preference and keeps no media history. Reports include SHA-256 fingerprints that can identify matching files. Review the report before sharing it.
- The corner check looks for a visible shape. It cannot decode proprietary invisible watermarks or identify a generator. Provider links require a separate, deliberate visit.

## Build from source

Use Node.js 22.18 or newer. npm installs the tools. The model command fetches pinned weights from Hugging Face and checks their digests. After the build the app works offline.

```sh
npm ci --ignore-scripts --no-bin-links
npm run models
npm run check
npm test
python3 -B -m unittest discover -s tests
node scripts/results.mjs
npm run build
python3 -I -B serve.py --open
```

With Chrome installed, run `npm run test:browser`. Set `CHROME_BIN` to an alternate executable or `EXTENDED=1` to include the larger model and additional video samples. Run `python3 -I -B scripts/package.py .artifacts` to build a portable ZIP.

[MIT](LICENSE) for FrameAssay code and artwork. Models, examples, trust lists and dependencies retain their [respective licenses](docs/NOTICE.md).

# What leaves the browser?

When you open the [hosted app](https://jayantkjais.github.io/frameassay/), your browser requests the site, its local fonts, example assets and any model files you need from GitHub Pages. The host receives normal web traffic, including IP addresses and requested paths. The app has no analytics, ad scripts, sign-in or media upload endpoint.

## During a check

- FrameAssay decodes selected media locally. It processes pixels, sampled frames, signatures and fingerprints in your browser. File contents, names, hashes and results are never added to model requests or share links.
- The [signature reader](../src/cred.ts) uses a bundled trust snapshot. It skips WebM and makes no remote manifest or live revocation requests. Missing history is common after screenshots, edits and messaging.
- Following a link to another site leaves FrameAssay. Any file you give a separate provider is subject to that provider’s rules.
- The [offline package](https://github.com/jayantkjais/frameassay/releases/latest) contains the runtime, models, trust lists and examples. Start the included loopback server before going offline or while disconnected.

## After a check

The app keeps the current file and report in memory for as long as you need them. Close the tab when finished. There is no history of checked files in FrameAssay. Your operating system, browser, clipboard, extensions or downloads folder can retain their own records.

On HTTPS the app can save verified model weights in Cache Storage under `frameassay.models.v1`. Each cached model is checked against its expected size and SHA-256 before use. Use **Privacy** in the app to remove that cache. A saved theme preference and the browser’s ordinary HTTP cache are separate. Blocking storage can cause repeat downloads.

## Comparing photos and matching reports

JPEG export tests use temporary copies in memory. FrameAssay never writes over a source file. The report matcher reads the fingerprints in a FrameAssay JSON file and computes a digest of the file you select. It does not contact an issuer, download a model or verify the statements in the report.

## Before you share a report

Saved reports omit source media and its filename. They can contain dimensions, times, issuer information and a file fingerprint that can identify a matching copy. A comparison contains two fingerprints. Frame and simulated JPEG reports can also identify the source file. Review exports before sending them to anyone. A model reading can be wrong. Ask for the original file and supporting context before taking action.

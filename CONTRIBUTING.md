# Contributing to FrameAssay

A useful bug report tells us how to reproduce a specific result without exposing anyone’s media. Include the browser and version, operating system, mode, file type, approximate size and the shortest steps to reproduce. For video, add the codec and timestamp if known. Describe what you expected and what happened.

Use a built-in example or a synthetic fixture you have permission to share. Keep personal media, private URLs, credentials and full reports out of public issues. For a security issue, see [private reporting](SECURITY.md).

## Test a change

1. Follow the [build steps](README.md#build-from-source). The test suite uses the locked model versions.
2. Run `npm run test:results`, `npm run test:browser`, `npm run test:lite` and `npm run test:web` after building. Run `WEB_RUNTIME=1 node tests/web.mjs` to simulate a host without cross-origin isolation. The resilience tests use a local server.
3. Check a narrow touch viewport, keyboard navigation, dark mode and reduced motion. For visual changes, include screenshots using the built-in examples. Keep text selectable and the page usable with enlarged fonts.
4. Test cancellation and file replacement. A failed check must leave no stale result in view. Keep the local processing boundary intact.
5. Describe the behavior change and test coverage in the pull request.

## Changes to detection

Document the rule, failure case and expected trade-off. Include a regression test. Keep the [evaluation data](docs/method.md#repeat-the-measurement) separate from tuning. A change to a measured component requires a new measurement before the result can be attributed to that version. Do not reuse prior scores for a new model or policy. Include source and redistribution terms for new models or example files.

## Publishing

The manual Pages workflow accepts the version and SHA-256 of a tested portable release. It downloads the named ZIP, verifies it, checks the extracted model digests and deploys only its static site. It never deploys contributor branches. Test the extracted archive before publishing and the public URL again after deployment.

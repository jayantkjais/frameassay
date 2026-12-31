# Third-party materials

The MIT license in the project root covers Jayant Jaiswal's code and original
artwork. Other works retain their own terms. The complete license notices for
the packaged application are in [notices.txt](../public/notices.txt).

## Detectors

[models.lock.json](../models.lock.json) records the exact Hugging Face
revision and digest used for each weight file. Downloads are unchanged.

* [Thermostatic's Community Forensics frontier detector](https://huggingface.co/Thermostatic/community-forensics-frontier-detector-2026-08) is an independent MIT-licensed fine-tune of [OwensLab's 384 model](https://huggingface.co/OwensLab/commfor-model-384). [Upstream code](https://github.com/JeongsooP/Community-Forensics) by Jeongsoo Park and contributors.
* [Deckard618's imdet PE-Core Small](https://huggingface.co/Deckard618/imdet/tree/17e493fd263f9195999d01dde1eee78ea8956638/pe_small) derives from Meta's Perception Encoder. Only the Apache-2.0 PE-Core Small model is used.
* [Smaug web](https://huggingface.co/21amd21/smaug-ai-image-detector-web) by 21amd21 is a quantized export of [Abacus.AI's detector](https://huggingface.co/abacusai/Smaug-AI-Image-Detector). Apache-2.0.

## Examples

* Red fox photograph from [Unsplash](https://images.unsplash.com/photo-1474511320723-9a56873867b5?fit=max&w=1760&q=92&fm=jpg), under the [Unsplash License](https://unsplash.com/license).
* NASA portrait of Eileen Collins from [scikit-image](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.astronaut), public domain. No endorsement implied.
* Reading room and eagle, files 0001 and 0007 of [ash12321's Nano Banana Pro collection](https://huggingface.co/datasets/ash12321/nano-banana-pro-generated-1k/tree/01f43edd35eb2f47f5ea77cfb223d173083d61ad), MIT per the dataset author.
* Snow leopard video and a reduced still frame extracted for the thumbnail, [Rapidata Veo 3.1 preference collection](https://huggingface.co/datasets/Rapidata/text-2-video-human-preferences-veo3.1/blob/9b5ffd5a1ce186b746990e554dba2a03ee74434d/videos/veo31_16_0.mp4), Apache-2.0. The video is unchanged.

## Trust and runtime

The [C2PA Conformance Program](https://github.com/c2pa-org/conformance-public/tree/66084773fac2fd236ca3aac125b7a69cb04f80f2/trust-list) supplies both PEM files. Unmodified under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They are snapshots. New issuers or changes in trust after this revision may give different results.

The interface uses [Instrument Serif Italic](https://github.com/google/fonts/tree/main/ofl/instrumentserif) by Instrument under the [SIL OFL 1.1](../public/instrument-OFL.txt). The illustration for link previews uses the same licensed fox photo. The small previews, JPEG copy and sample frames are derived from the example files described above.

The app includes Public Sans (SIL OFL 1.1), ONNX Runtime Web (MIT), Content Authenticity Initiative C2PA Web (MIT), and transitive dependencies. See the [license texts](../public/notices.txt). The evaluation manifests link to source files under separate terms. The downloaded benchmark corpus is excluded from the application and repository.

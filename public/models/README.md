# public/models

| Path | In git? | What | Source | License |
| --- | --- | --- | --- | --- |
| `meme-embeddings.json` | yes | A fingerprint (512 numbers) of every Imgflip meme | made by `npm run clip` (`scripts/build-clip.ts`) | derived data: numbers only, no images |
| `meme-embeddings.model.json` | yes | Which model made those numbers (a test checks it matches `lib/clipConfig.ts`) | `npm run clip` | |
| `ort/ort-wasm-simd-threaded.{mjs,wasm}` | yes | The ONNX Runtime Web wasm backend that runs the model (always served from this site) | copied from `node_modules/onnxruntime-web/dist` (package `onnxruntime-web`, pulled in by `@huggingface/transformers`) | MIT |
| `<model id>/` e.g. `Xenova/clip-vit-base-patch32/` | **no** (git-ignored) | The model weights, only for self-hosting | `npm run model:download` | see below |

## Which model, and where it is loaded from

The model is named in ONE place, `lib/clipConfig.ts`: `Xenova/clip-vit-base-patch32` at a pinned commit
(`revision`), 8-bit, image half only (about 85 MB). Both the browser and `npm run clip` read it.

- **License: MIT.** Xenova/clip-vit-base-patch32 (https://huggingface.co/Xenova/clip-vit-base-patch32, `license: mit`) is an ONNX conversion of
  OpenAI's CLIP ViT-B/32 (https://github.com/openai/CLIP, MIT, Copyright (c) 2021 OpenAI). MIT allows commercial use and
  public websites; keep the copyright and license notice with any copy you redistribute.
- **Not used: MobileCLIP.** It is smaller (12 MB) but Apple's weights license (`LICENSE_MODELS`) is research-only and excludes
  "use in any commercial product or service", so it is not used here.
- **Default (`hub`)**: the browser downloads the weights from the Hugging Face hub on the first visit and keeps them in the
  Cache API, so a repeat visit downloads nothing. Only static model files are requested; the photo is never sent.
- **Self-hosted (`self`)**: run `npm run model:download`, then build with `NEXT_PUBLIC_CLIP_HOSTING=self`. The weights are
  served from this folder and no third party is contacted.

Run `npm run clip` again whenever the Imgflip meme list or the model changes, and commit `meme-embeddings*.json` before pushing.
Meme images are never saved here.

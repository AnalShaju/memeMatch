/*
 * The ONE place that says which image model is used. The browser (lib/clipModel.ts, in a Web Worker) and the
 * fingerprint script (scripts/build-clip.ts) both read it, so a meme and a user's photo always get numbers from
 * the same model. Change the model here, then run `npm run clip` again (the saved fingerprints are model-specific).
 */
export const CLIP = {
  /** Hugging Face model id (transformers.js ONNX export). Only its image half is used. */
  model: "Xenova/clip-vit-base-patch32",
  /**
   * The exact commit of the model repo that is loaded (never "main", which can change under us). The fingerprints
   * in public/models were made with this revision. MIT license (OpenAI CLIP).
   */
  revision: "6b7c523703ae26e39be4b03774966f8571c7f523",
  /** Which weights file: "q8" is onnx/vision_model_quantized.onnx. */
  dtype: "q8" as "q8" | "q4" | "fp16",
  /** The model's input is size x size pixels. */
  size: 224,
  /** Per-channel normalization of the 0..1 pixels, from the model's preprocessor_config.json. */
  mean: [0.48145466, 0.4578275, 0.40821073],
  std: [0.26862954, 0.26130258, 0.27577711],
  /** Length of the fingerprint. */
  dim: 512,
};

/**
 * Where the model files come from:
 *   "hub":  Hugging Face (default). Downloaded once per browser and kept in the Cache API.
 *   "self": this site, from public/models/<model id>/ (set NEXT_PUBLIC_CLIP_HOSTING=self, then build; `npm run model:download`
 *           fills the folder). No third party is contacted in this mode.
 * The photo is never sent anywhere in either mode: only these static model files are requested.
 */
export const HOSTING: "hub" | "self" = process.env.NEXT_PUBLIC_CLIP_HOSTING === "self" ? "self" : "hub";

/** The weights file inside the model repo, e.g. "onnx/vision_model_quantized.onnx". Used by the loader, the downloader and the health check. */
export const WEIGHTS_FILE = `onnx/vision_model${{ q8: "_quantized", q4: "_q4", fp16: "_fp16" }[CLIP.dtype]}.onnx`;

/** A file of the pinned model revision on the Hugging Face hub. */
export const hubUrl = (file: string): string => `https://huggingface.co/${CLIP.model}/resolve/${CLIP.revision}/${file}`;

# MediaPipe files (self-hosted)

Everything here is served from our own origin. Nothing loads from a CDN at runtime,
and the user's photo never leaves the browser.

## face_landmarker.task

- What: MediaPipe Face Landmarker model (float16), outputs face landmarks and 52 blendshape scores.
- Source: https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
- Docs / model card: https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker
- License: Apache License 2.0 (Google MediaPipe). See the model card above for the terms that apply to the model.

## wasm/

- What: the WebAssembly runtime for `@mediapipe/tasks-vision`, copied unchanged from
  `node_modules/@mediapipe/tasks-vision/wasm`.
- Source: https://www.npmjs.com/package/@mediapipe/tasks-vision
- License: Apache License 2.0.
- Keep it in sync with the installed package version: after upgrading `@mediapipe/tasks-vision`,
  copy the `wasm` folder again.

Only `vision_wasm_internal.{js,wasm}` (the SIMD build) is requested by current browsers, and `vision_wasm_nosimd_internal.*`
is the fallback for browsers without SIMD. The `vision_wasm_module_internal.*` pair is never requested (it is for module
workers) and was removed.

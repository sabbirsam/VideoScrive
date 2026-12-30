# Vendored: Transformers.js and ONNX Runtime Web

Copied unchanged from `node_modules` so the page (served only from `src/`) can load them.

| File | From | Version | Licence |
|---|---|---|---|
| `transformers.min.js` | `@huggingface/transformers/dist` (browser bundle, includes the ONNX Runtime Web loader) | 4.3.2 | Apache-2.0, `LICENSE-transformers.txt` |
| `ort-wasm-simd-threaded.asyncify.mjs`, `.wasm` (the build this Transformers.js bundle loads, for both WebGPU and WebAssembly) | `onnxruntime-web/dist` | 1.31.0-dev.20260914-8d85527a0 (the version Transformers.js 4.3.2 pins) | MIT, `LICENSE-onnxruntime.txt` |

`transformers.min.js` is not in git: `npm install` copies it here (`tools/copy-vendor.mjs`), because GitHub push
protection mistakes a model name in it for an API key.

Refresh: copy the other files again after updating the packages.

AI models are not stored here. They are downloaded once by the main process (`src/main/feat-ai.js`)
into `%APPDATA%\VideoScrive\models\hf\<repo>` and read through `wvs://app/__media`.

| Model | Licence | Download |
|---|---|---|
| onnx-community/depth-anything-v2-small (`onnx/model.onnx`) | Apache-2.0 | 99 MB |
| Xenova/slimsam-77-uniform (vision encoder + prompt decoder) | Apache-2.0 | 40 MB |
| onnx-community/BiRefNet_lite-ONNX (`onnx/model.onnx`), graphics card only | MIT | 224 MB |
| BritishWerewolf/U-2-Net (`onnx/model.onnx`), U²-Net by Qin et al. | Apache-2.0 | 176 MB |
| Xenova/swin2SR-classical-sr-x2-64 (`onnx/model.onnx`) | Apache-2.0 | 54 MB |

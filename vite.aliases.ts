import path from "path";

/** Aliasy wspólne dla Vite i Vitest: testy rozwiązują importy tak samo jak build. */
export const aliases = [
  { find: "@", replacement: path.resolve(__dirname, "./src") },
  // Faza 9: silnik WASM ONNX Runtime jako zasób (adres), bo `exports` paczki nie udostępnia `dist/`.
  { find: /^@ort-wasm\?url$/, replacement: `${path.resolve(__dirname, "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm")}?url` },
];

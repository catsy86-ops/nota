/**
 * Faza 9 (lokalne AI): model osadzeń `multilingual-e5-small` (int8, decyzja właściciela 2026-12-12).
 * Pliki są przypięte do rewizji repozytorium i sprawdzane SHA-256 po pobraniu — inna treść pod tym samym
 * adresem nie trafi do pamięci. Model, tokenizer i silnik WASM leżą w jednym Cache Storage (`MODEL_CACHE`),
 * więc po pobraniu wszystko działa bez sieci, a „Usuń model” kasuje jeden cache.
 */
import ortWasmUrl from "@ort-wasm?url";

export const AI_MODEL = {
  repo: "Xenova/multilingual-e5-small",
  rev: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  /** Długość wektora (wymiar ukryty modelu). */
  dims: 384,
  /** Najwięcej tokenów na jedno wejście (`model_max_length`). */
  maxTokens: 512,
} as const;

/** Zmiana modelu albo sposobu liczenia = nowa nazwa: stare osadzenia w IndexedDB odpadają po `model`. */
export const MODEL_TAG = "e5s-761b726d-v1";
export const MODEL_CACHE = "notki-ai-e5s-761b726d";
/** Baza osadzeń (Worker); tutaj, żeby czyszczenie nie musiało ładować Workera. */
export const EMBED_DB = "notki-ai-embeddings-v1";

export interface ModelFile {
  key: "model" | "tokenizer" | "tokenizerConfig" | "wasm";
  url: string;
  /** Rozmiar w bajtach (pasek postępu i sprawdzenie). */
  bytes: number;
  /** SHA-256 szesnastkowo — sprawdzane przed zapisem do cache. */
  sha256: string;
  /** Skąd: Hugging Face (`endpointFetch`) albo paczka aplikacji (`sameOriginFetch`). */
  origin: "hf" | "app";
}

const hf = (path: string) => `https://huggingface.co/${AI_MODEL.repo}/resolve/${AI_MODEL.rev}/${path}`;

export const MODEL_FILES: readonly ModelFile[] = [
  { key: "tokenizerConfig", url: hf("tokenizer_config.json"), bytes: 443, sha256: "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b", origin: "hf" },
  { key: "tokenizer", url: hf("tokenizer.json"), bytes: 17_082_730, sha256: "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39", origin: "hf" },
  // Silnik ONNX Runtime 1.31.1 (WASM, jeden wątek) z paczki aplikacji — poza precache, kopiowany do cache modelu przy pobraniu.
  // Suma też tu: po wdrożeniu stary adres zwraca `index.html` (przepisanie SPA) — bez sumy trafiłby do cache jako silnik.
  // `ai.test.ts` pilnuje, że plik w `node_modules` ma tę sumę (aktualizacja onnxruntime-web = nowa suma i rozmiar).
  { key: "wasm", url: ortWasmUrl, bytes: 14_848_852, sha256: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d", origin: "app" },
  { key: "model", url: hf("onnx/model_quantized.onnx"), bytes: 118_308_185, sha256: "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193", origin: "hf" },
];

export const MODEL_TOTAL_BYTES = MODEL_FILES.reduce((s, f) => s + f.bytes, 0);

export function modelFileUrl(key: ModelFile["key"]): string {
  return MODEL_FILES.find((f) => f.key === key)!.url;
}

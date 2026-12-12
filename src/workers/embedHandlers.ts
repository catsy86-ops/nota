import { createStore, del, entries, set, clear } from "idb-keyval";
import { AI_MODEL, EMBED_DB, MODEL_TAG } from "@/lib/ai/model";
import { readModelFile } from "@/lib/ai/modelCache";
import { centroid, meanPoolNormalize, topNotes, type Scored } from "@/lib/ai/vectors";
import type { NotePassages } from "@/lib/ai/passages";

/**
 * Faza 9: Worker osadzeń. Model (ONNX Runtime WASM, jeden wątek) i tokenizer czyta z Cache Storage — bez sieci.
 * Osadzenia fragmentów żyją w pamięci Workera i w IndexedDB (`EMBED_DB`, per urządzenie, nie w Yjs ani w kopii):
 * strona przysyła tylko notatki o zmienionym odcisku, małymi porcjami, żeby zapytania wchodziły między nie.
 * Notatek prywatnych strona tu nie przysyła (`embeddable`), a `remove` usuwa te, które zniknęły lub się zablokowały.
 */

interface Stored {
  model: string;
  fp: string;
  /** Fragmenty jeden po drugim, każdy `AI_MODEL.dims` liczb. */
  vecs: Float32Array;
}

type Ort = typeof import("onnxruntime-web/wasm");
interface Encoder {
  ort: Ort;
  session: import("onnxruntime-web/wasm").InferenceSession;
  tokenizer: import("@huggingface/tokenizers").Tokenizer;
  needsTypeIds: boolean;
}

const store = createStore(EMBED_DB, "vectors");
const notes = new Map<string, Stored>();
let encoder: Promise<Encoder> | null = null;
let loaded: Promise<void> | null = null;

async function loadEncoder(): Promise<Encoder> {
  const [ort, { Tokenizer }, wasm, model, tokJson, tokCfg] = await Promise.all([
    import("onnxruntime-web/wasm"),
    import("@huggingface/tokenizers"),
    readModelFile("wasm"),
    readModelFile("model"),
    readModelFile("tokenizer"),
    readModelFile("tokenizerConfig"),
  ]);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = wasm;
  const dec = new TextDecoder();
  const tokenizer = new Tokenizer(JSON.parse(dec.decode(tokJson)), JSON.parse(dec.decode(tokCfg)));
  const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return { ort, session, tokenizer, needsTypeIds: session.inputNames.includes("token_type_ids") };
}

function getEncoder(): Promise<Encoder> {
  encoder ??= loadEncoder().catch((e: unknown) => { encoder = null; throw e; });
  return encoder;
}

async function loadStored(): Promise<void> {
  try {
    for (const [id, v] of await entries<string, Stored>(store)) {
      if (v && v.model === MODEL_TAG && v.vecs instanceof Float32Array && v.vecs.length % AI_MODEL.dims === 0) notes.set(id, v);
      else await del(id, store);
    }
  } catch {
    notes.clear();
  }
}

/** Osadza teksty (z prefiksami e5) porcją z dopełnieniem; tokeny ponad limit modelu są ucinane. */
async function embed(texts: string[]): Promise<Float32Array[]> {
  if (!texts.length) return [];
  const { ort, session, tokenizer, needsTypeIds } = await getEncoder();
  const enc = texts.map((t) => {
    const e = tokenizer.encode(t);
    const max = AI_MODEL.maxTokens;
    // Ucięcie z zachowaniem tokenu końca (`</s>`), jak `truncation: true` w transformers.
    return e.ids.length <= max ? e.ids : [...e.ids.slice(0, max - 1), e.ids[e.ids.length - 1]];
  });
  const len = Math.max(...enc.map((ids) => ids.length));
  const n = enc.length;
  const ids = new BigInt64Array(n * len);
  const mask = new BigInt64Array(n * len);
  enc.forEach((row, b) => row.forEach((id, t) => { ids[b * len + t] = BigInt(id); mask[b * len + t] = 1n; }));
  // Dopełnienie: `<pad>` = 1 w XLM-R; i tak zakryte maską.
  for (let i = 0; i < ids.length; i++) if (!mask[i]) ids[i] = 1n;
  const feeds: Record<string, import("onnxruntime-web/wasm").Tensor> = {
    input_ids: new ort.Tensor("int64", ids, [n, len]),
    attention_mask: new ort.Tensor("int64", mask, [n, len]),
  };
  if (needsTypeIds) feeds.token_type_ids = new ort.Tensor("int64", new BigInt64Array(n * len), [n, len]);
  const out = await session.run(feeds);
  const hidden = out[session.outputNames[0]];
  const vecs = meanPoolNormalize(hidden.data as Float32Array, mask, n, len, AI_MODEL.dims);
  hidden.dispose?.();
  return vecs;
}

function* vectors(): Iterable<[string, Float32Array]> {
  for (const [id, v] of notes) yield [id, v.vecs];
}

/** Zapisane osadzenia w pamięci — także po ponownym otwarciu Workera (zamykany przy bezczynności). */
const ensureLoaded = () => (loaded ??= loadStored());

function concat(vs: Float32Array[]): Float32Array {
  const out = new Float32Array(vs.length * AI_MODEL.dims);
  vs.forEach((v, i) => out.set(v, i * AI_MODEL.dims));
  return out;
}

export const embedHandlers = {
  /** Wczytuje model i zapisane osadzenia; zwraca odciski (id → fp) i czas wczytania modelu w ms. */
  init: async (): Promise<{ fps: [string, string][]; loadMs: number }> => {
    const t0 = performance.now();
    await Promise.all([getEncoder(), ensureLoaded()]);
    return { fps: [...notes].map(([id, v]) => [id, v.fp]), loadMs: Math.round(performance.now() - t0) };
  },
  /** Osadza notatki (cała porcja naraz) i zapisuje. Zwraca czas w ms (pomiar „słaby telefon”). */
  index: async (items: NotePassages[]): Promise<number> => {
    const t0 = performance.now();
    await ensureLoaded();
    const flat = items.flatMap((it) => it.passages);
    // Porcje po 8 fragmentów: dłuższe dopełnienie w większej porcji kosztuje więcej niż zysk z jednego wywołania.
    const vecs: Float32Array[] = [];
    for (let i = 0; i < flat.length; i += 8) vecs.push(...(await embed(flat.slice(i, i + 8))));
    let at = 0;
    for (const it of items) {
      const v: Stored = { model: MODEL_TAG, fp: it.fp, vecs: concat(vecs.slice(at, at + it.passages.length)) };
      at += it.passages.length;
      notes.set(it.id, v);
      await set(it.id, v, store).catch(() => { /* brak miejsca: zostaje w pamięci do końca sesji */ });
    }
    return Math.round(performance.now() - t0);
  },
  remove: async (ids: string[]): Promise<void> => {
    await ensureLoaded();
    for (const id of ids) {
      notes.delete(id);
      await del(id, store).catch(() => undefined);
    }
  },
  /** Najbliższe notatki dla zapytania (tekst z prefiksem „query: ”). */
  query: async (text: string, k: number): Promise<Scored[]> => {
    const [[q]] = await Promise.all([embed([text]), ensureLoaded()]);
    return topNotes(q, vectors(), k);
  },
  /** Notatki najbliższe danej (środek jej fragmentów); pusta lista, gdy notatki nie ma w indeksie. */
  similar: async (id: string, k: number): Promise<Scored[]> => {
    await ensureLoaded();
    const own = notes.get(id);
    const c = own ? centroid(own.vecs, AI_MODEL.dims) : null;
    return c ? topNotes(c, vectors(), k, (x) => x === id) : [];
  },
  /** Czyści osadzenia (po „Usuń model”). */
  clear: async (): Promise<void> => {
    notes.clear();
    await clear(store).catch(() => undefined);
  },
};

export type EmbedHandlers = typeof embedHandlers;

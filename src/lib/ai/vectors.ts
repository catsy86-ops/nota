/**
 * Faza 9: czysta matematyka osadzeń — bez modelu, testowalna w Vitest.
 * Wektory są znormalizowane (długość 1), więc podobieństwo kosinusowe = iloczyn skalarny.
 */

/**
 * Średnia z ukrytych stanów po tokenach z maską (padding się nie liczy) i normalizacja — sposób z karty modelu e5.
 * `hidden` ma kształt [batch, tokens, dims] spłaszczony wierszami, `mask` — [batch, tokens].
 */
export function meanPoolNormalize(hidden: ArrayLike<number>, mask: ArrayLike<number>, batch: number, tokens: number, dims: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let b = 0; b < batch; b++) {
    const v = new Float32Array(dims);
    let count = 0;
    for (let t = 0; t < tokens; t++) {
      if (!mask[b * tokens + t]) continue;
      count++;
      const base = (b * tokens + t) * dims;
      for (let d = 0; d < dims; d++) v[d] += hidden[base + d];
    }
    let norm = 0;
    for (let d = 0; d < dims; d++) { v[d] /= Math.max(count, 1); norm += v[d] * v[d]; }
    norm = Math.sqrt(norm) || 1;
    for (let d = 0; d < dims; d++) v[d] /= norm;
    out.push(v);
  }
  return out;
}

/** Iloczyn skalarny wektora `q` z wektorem nr `row` w spłaszczonej tablicy `flat`. */
export function dotAt(q: Float32Array, flat: Float32Array, row: number): number {
  const dims = q.length;
  const base = row * dims;
  let s = 0;
  for (let d = 0; d < dims; d++) s += q[d] * flat[base + d];
  return s;
}

export interface Scored {
  id: string;
  score: number;
}

/**
 * Najlepsze `k` notatek dla zapytania: wynik notatki to najlepszy z jej fragmentów (`vecs` = fragmenty jeden
 * po drugim). `skip` pomija notatki (np. samą siebie przy „Podobnych”).
 */
export function topNotes(q: Float32Array, notes: Iterable<[string, Float32Array]>, k: number, skip?: (id: string) => boolean): Scored[] {
  const dims = q.length;
  // Lista `k` najlepszych, malejąco (remis: id rosnąco) — bez sortowania wszystkich notatek.
  const top: Scored[] = [];
  const beats = (a: Scored, b: Scored) => a.score > b.score || (a.score === b.score && a.id < b.id);
  if (!(k > 0)) return top;
  for (const [id, vecs] of notes) {
    if (skip?.(id)) continue;
    const rows = Math.floor(vecs.length / dims);
    if (!rows) continue;
    let best = -Infinity;
    for (let r = 0; r < rows; r++) best = Math.max(best, dotAt(q, vecs, r));
    // NaN (wektor 0/0, zły wiersz z IndexedDB) na koniec — inaczej blokowałby wstawianie lepszych trafień.
    const hit = { id, score: Number.isNaN(best) ? -Infinity : best };
    if (top.length === k && !beats(hit, top[k - 1])) continue;
    let i = top.length;
    while (i > 0 && beats(hit, top[i - 1])) i--;
    top.splice(i, 0, hit);
    if (top.length > k) top.pop();
  }
  return top;
}

/** Średnia fragmentów notatki (znormalizowana) — jeden wektor „o czym jest notatka”. */
export function centroid(vecs: Float32Array, dims: number): Float32Array | null {
  const rows = Math.floor(vecs.length / dims);
  if (!rows) return null;
  const v = new Float32Array(dims);
  for (let r = 0; r < rows; r++) for (let d = 0; d < dims; d++) v[d] += vecs[r * dims + d];
  let norm = 0;
  for (let d = 0; d < dims; d++) norm += v[d] * v[d];
  norm = Math.sqrt(norm) || 1;
  for (let d = 0; d < dims; d++) v[d] /= norm;
  return v;
}

/**
 * Reciprocal Rank Fusion: łączy listy uszeregowanych id (np. MiniSearch i znaczeniowe) bez porównywania ich
 * punktacji. `k` = 60 jak w pracy Cormacka i in. Remis rozstrzyga pierwsza lista (słowa użytkownika mają pierwszeństwo).
 */
export function rrf(lists: readonly (readonly string[])[], k = 60): string[] {
  const score = new Map<string, number>();
  const first = new Map<string, number>();
  lists.forEach((list, li) => list.forEach((id, rank) => {
    score.set(id, (score.get(id) ?? 0) + 1 / (k + rank + 1));
    if (!first.has(id)) first.set(id, li * 1e6 + rank);
  }));
  return [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)! || first.get(a)! - first.get(b)!);
}

/**
 * Trafienia znaczeniowe warte pokazania: e5 daje ściśnięte wyniki (zwykle 0,75–0,9), więc liczy się odległość
 * od najlepszego, nie sama liczba. Zostają te nad `floor` i nie dalej niż `spread` od pierwszego.
 */
export function confidentHits(hits: readonly Scored[], floor = 0.8, spread = 0.04): Scored[] {
  if (!hits.length) return [];
  const top = hits[0].score;
  return hits.filter((h) => h.score >= floor && h.score >= top - spread);
}

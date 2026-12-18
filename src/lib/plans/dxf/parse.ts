import { aciColor } from "./aci";

/**
 * Parser DXF tekstowego (plan końcowy P6): bez zależności, uruchamiany w workerze. Wynik to geometria w odcinkach na
 * warstwę (współrzędne świata minus róg zasięgu, `Float32Array`), teksty, liczniki bloków i zasięg — rysowanie,
 * przyciąganie i szukanie biorą z tego to samo.
 *
 * Plik z zewnątrz, więc limity: liczba encji, odcinków, zagnieżdżenie bloków (i blok wstawiający sam siebie), wiersze
 * i kolumny MINSERT, punkty krzywych. Przekroczenie nie wywraca parsera — reszta jest pomijana, a `warnings` to mówi.
 */

export interface DxfLayer {
  name: string;
  /** Kolor warstwy `0xRRGGBB` (ACI albo truecolor). */
  color: number;
  /** Warstwa wyłączona (ujemny kolor) albo zamrożona — domyślnie ukryta. */
  off: boolean;
  /** Liczba odcinków po rozbiciu encji. */
  count: number;
}

export interface DxfText {
  str: string;
  /** Punkt wstawienia i wysokość w układzie świata (przed odjęciem rogu zasięgu). */
  x: number;
  y: number;
  h: number;
  /** Obrót w stopniach. */
  rot: number;
  layer: number;
}

export interface DxfInsert {
  name: string;
  x: number;
  y: number;
}

export interface DxfResult {
  layers: DxfLayer[];
  /** Na warstwę: `[x1, y1, x2, y2, …]` w jednostkach rysunku, minus `minX`/`minY` (Y w górę jak w DXF). */
  segs: Float32Array[];
  texts: DxfText[];
  /** Wstawienia bloków w modelu (bez zagnieżdżonych) — liczniki i pozycje do symboli (P8). */
  inserts: DxfInsert[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** `$INSUNITS` (0 — brak, 1 cal, 2 stopa, 4 mm, 5 cm, 6 m). */
  insunits: number;
  warnings: string[];
}

export const DXF_LIMITS = {
  entities: 500_000,
  segments: 1_500_000,
  depth: 8,
  minsert: 1_000,
  curvePoints: 512,
  texts: 50_000,
  inserts: 20_000,
  textChars: 500,
};

/** Jednostki `$INSUNITS` w metrach; inne (i brak) — `null`, skalę ustawia użytkownik. */
export const INSUNITS_METERS: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1 };

// ---------- Kodowanie ----------

const CODEPAGES: Record<string, string> = {
  ANSI_1250: "windows-1250", ANSI_1251: "windows-1251", ANSI_1252: "windows-1252", ANSI_1253: "windows-1253",
  ANSI_1254: "windows-1254", ANSI_1257: "windows-1257", DOS852: "ibm852", DOS866: "ibm866",
};

/**
 * Tekst pliku: AC1021 (2007) i nowsze są w UTF-8; starsze w stronie kodowej z `$DWGCODEPAGE` (polskie rysunki —
 * ANSI_1250). Sekwencje `\U+XXXX` zamieniane na znaki.
 */
export function decodeDxf(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 65_536));
  const ver = /\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*AC(\d{4})/.exec(head)?.[1];
  const cp = /\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*(\S+)/.exec(head)?.[1]?.toUpperCase();
  let label = "windows-1252";
  if (ver && Number(ver) >= 1021) label = "utf-8";
  else if (cp && CODEPAGES[cp]) label = CODEPAGES[cp];
  let text: string;
  try { text = new TextDecoder(label).decode(bytes); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
  return text.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

// ---------- Pary kodów grup ----------

type Pair = [number, string];

/** Co tyle linii pliku — postęp czytania (rzadko, żeby wiadomości z Workera nie zalały strony). */
const PROGRESS_LINES = 1 << 17;

function* pairs(text: string, onProgress?: (done: number) => void): Generator<Pair> {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i + 1 < lines.length; i += 2) {
    if (onProgress && i % PROGRESS_LINES === 0) onProgress(i / lines.length);
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code)) return;
    yield [code, lines[i + 1]];
  }
}

const num = (v: string | undefined, d = 0): number => {
  const n = v === undefined ? NaN : Number(v.trim());
  return Number.isFinite(n) ? n : d;
};

/** Encja: typ i jej pary (bez pary otwierającej `0`). */
interface Ent { type: string; g: Pair[] }

function first(e: Ent, code: number): string | undefined {
  for (const [c, v] of e.g) if (c === code) return v;
  return undefined;
}

// ---------- Geometria ----------

/** Macierz 2D `[a, b, c, d, e, f]`: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type M = [number, number, number, number, number, number];
const ID: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ap = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Liczba odcinków łuku: cięciwa odchyla się od łuku o najwyżej 0,5 % promienia. */
function arcSteps(r: number, sweep: number): number {
  const step = 2 * Math.acos(1 - 0.005);
  return Math.max(2, Math.min(DXF_LIMITS.curvePoints, Math.ceil(Math.abs(sweep) / step) || 2));
}

function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number): number[] {
  const n = arcSteps(r, a1 - a0);
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}

/** Łuk z „bulge” między dwoma wierzchołkami polilinii (tg ¼ kąta środkowego, znak — kierunek). */
function bulgePoints(x1: number, y1: number, x2: number, y2: number, b: number): number[] {
  const d = Math.hypot(x2 - x1, y2 - y1);
  if (!b || d === 0) return [x1, y1, x2, y2];
  const theta = 4 * Math.atan(b);
  const r = d / (2 * Math.sin(theta / 2));
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const h = r * Math.cos(theta / 2);
  const nx = -(y2 - y1) / d, ny = (x2 - x1) / d;
  const cx = mx + nx * h, cy = my + ny * h;
  const a0 = Math.atan2(y1 - cy, x1 - cx);
  return arcPoints(cx, cy, Math.abs(r), a0, a0 + theta);
}

/** B-spline (de Boor, bez wag) w `n` punktach. */
function bspline(deg: number, knots: number[], ctrl: number[][], n: number): number[] {
  const k = ctrl.length;
  if (k < 2) return [];
  const p = Math.max(1, Math.min(deg, k - 1));
  const kn = knots.length === k + p + 1 ? knots : Array.from({ length: k + p + 1 }, (_, i) => (i <= p ? 0 : i >= k ? 1 : (i - p) / (k - p)));
  const t0 = kn[p], t1 = kn[k];
  const out: number[] = [];
  for (let s = 0; s <= n; s++) {
    const t = Math.min(t1 - 1e-12, t0 + ((t1 - t0) * s) / n);
    let span = p;
    while (span < k - 1 && t >= kn[span + 1]) span++;
    const d = Array.from({ length: p + 1 }, (_, j) => [...ctrl[span - p + j]]);
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const i = span - p + j;
        const den = kn[i + p - r + 1] - kn[i];
        const a = den === 0 ? 0 : (t - kn[i]) / den;
        d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1]];
      }
    }
    out.push(d[p][0], d[p][1]);
  }
  return out;
}

/** Kody znaków DXF w tekstach: `%%c` średnica, `%%d` stopień, `%%p` plus-minus, `%%%` procent; `%%u`/`%%o` (podkreślenie) znikają. */
export function dxfSymbols(s: string): string {
  return s.replace(/%%([cdpuo%])/gi, (_, c: string) => ({ c: "Ø", d: "°", p: "±", u: "", o: "", "%": "%" })[c.toLowerCase()] ?? "");
}

/** Tekst MTEXT bez formatowania — liniowo, bez wyrażeń regularnych z nawrotami. */
export function stripMtext(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{" || c === "}") continue;
    if (c !== "\\") { out += c; continue; }
    const n = s[i + 1];
    if (n === undefined) break;
    if (n === "P" || n === "~") { out += " "; i++; continue; }
    if (n === "\\" || n === "{" || n === "}") { out += n; i++; continue; }
    if ("LlOoKk".includes(n)) { i++; continue; }
    if ("ACcFfHhQqTtWwpS".includes(n)) {
      // Kod z argumentem do średnika (\fArial|b0;, \H2.5x;, \S1/2; — ułamek zostaje jako „1/2”).
      const end = s.indexOf(";", i + 2);
      if (n === "S" && end > 0) out += s.slice(i + 2, end).replace(/[#^]/g, "/");
      i = end < 0 ? s.length : end;
      continue;
    }
    out += n;
    i++;
  }
  return out.replace(/\s+/g, " ").trim();
}

// ---------- Parser ----------

/** `onProgress` (0–1): czytanie par to 90 %, rozbicie bloków i zasięg — reszta (Fala 0.3). */
export function parseDxf(text: string, onProgress?: (done: number) => void): DxfResult {
  const warnings = new Set<string>();
  const layerIndex = new Map<string, number>();
  const layers: DxfLayer[] = [];
  const raw: number[][] = [];
  const texts: DxfText[] = [];
  const inserts: DxfInsert[] = [];
  const blocks = new Map<string, { bx: number; by: number; ents: Ent[] }>();
  let insunits = 0;
  let segCount = 0;
  let entCount = 0;

  const layerOf = (name: string): number => {
    const key = name || "0";
    let i = layerIndex.get(key);
    if (i === undefined) {
      i = layers.length;
      layerIndex.set(key, i);
      layers.push({ name: key.slice(0, 255), color: 0xffffff, off: false, count: 0 });
      raw.push([]);
    }
    return i;
  };

  const seg = (layer: number, m: M, x1: number, y1: number, x2: number, y2: number) => {
    if (segCount >= DXF_LIMITS.segments) { warnings.add("Za dużo linii — część rysunku pominięta."); return; }
    const [a, b] = ap(m, x1, y1), [c, d] = ap(m, x2, y2);
    if (![a, b, c, d].every(Number.isFinite)) return;
    raw[layer].push(a, b, c, d);
    layers[layer].count++;
    segCount++;
  };
  const poly = (layer: number, m: M, pts: number[], closed = false) => {
    for (let i = 2; i < pts.length; i += 2) seg(layer, m, pts[i - 2], pts[i - 1], pts[i], pts[i + 1]);
    if (closed && pts.length >= 6) seg(layer, m, pts[pts.length - 2], pts[pts.length - 1], pts[0], pts[1]);
  };

  // --- odczyt sekcji ---
  const it = pairs(text, onProgress && ((f) => onProgress(f * 0.9)));
  let section = "";
  let cur: Ent | null = null;
  let tableEnt: Ent | null = null;
  const model: Ent[] = [];
  let block: { name: string; bx: number; by: number; ents: Ent[] } | null = null;
  let headerVar = "";

  const flush = () => {
    if (!cur) return;
    if (section === "ENTITIES") model.push(cur);
    else if (section === "BLOCKS" && block && cur.type !== "BLOCK" && cur.type !== "ENDBLK") block.ents.push(cur);
    cur = null;
  };
  const flushTable = () => {
    if (tableEnt?.type === "LAYER") {
      const name = first(tableEnt, 2);
      if (name !== undefined) {
        const i = layerOf(name.trim());
        const aci = num(first(tableEnt, 62), 7);
        const tc = first(tableEnt, 420);
        layers[i].color = tc !== undefined ? num(tc) & 0xffffff : aciColor(aci);
        layers[i].off = aci < 0 || (num(first(tableEnt, 70)) & 1) === 1;
      }
    }
    tableEnt = null;
  };

  for (const [code, value] of it) {
    const v = value.trim();
    if (code === 0) {
      if (section === "TABLES") flushTable();
      else flush();
      if (v === "SECTION") { section = ""; continue; }
      if (v === "ENDSEC") { section = ""; continue; }
      if (v === "EOF") break;
      if (section === "TABLES") { tableEnt = { type: v, g: [] }; continue; }
      if (section === "BLOCKS" && v === "BLOCK") { block = { name: "", bx: 0, by: 0, ents: [] }; cur = { type: v, g: [] }; continue; }
      if (section === "BLOCKS" && v === "ENDBLK") {
        if (block?.name) blocks.set(block.name, block);
        block = null;
        cur = { type: v, g: [] };
        continue;
      }
      if (++entCount > DXF_LIMITS.entities) { warnings.add("Za dużo elementów — część rysunku pominięta."); break; }
      cur = { type: v, g: [] };
      continue;
    }
    if (code === 2 && section === "" && !cur && !tableEnt) { section = v; continue; }
    if (section === "HEADER") {
      if (code === 9) headerVar = v;
      else if (headerVar === "$INSUNITS" && code === 70) insunits = num(v);
      continue;
    }
    if (section === "TABLES") { tableEnt?.g.push([code, value]); continue; }
    if (cur) {
      cur.g.push([code, value]);
      if (cur.type === "BLOCK" && block) {
        if (code === 2) block.name = v;
        else if (code === 10) block.bx = num(v);
        else if (code === 20) block.by = num(v);
      }
    }
  }
  flush();

  // --- rozbicie encji ---
  const emitList = (ents: Ent[], m: M, inherit: number | null, depth: number, stack: string[], top: boolean) => {
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i];
      if (e.type === "POLYLINE") {
        const verts: number[] = [], bulges: number[] = [];
        let j = i + 1;
        for (; j < ents.length && ents[j].type === "VERTEX"; j++) {
          verts.push(num(first(ents[j], 10)), num(first(ents[j], 20)));
          bulges.push(num(first(ents[j], 42)));
        }
        if (j < ents.length && ents[j].type === "SEQEND") j++;
        emitPoly(e, m, inherit, verts, bulges);
        i = j - 1;
        continue;
      }
      emit(e, m, inherit, depth, stack, top);
    }
  };

  const layerFor = (e: Ent, inherit: number | null) => {
    const name = (first(e, 8) ?? "0").trim();
    return inherit !== null && name === "0" ? inherit : layerOf(name);
  };
  /** OCS z wytłoczeniem (0, 0, −1): lustro osi X — tak zapisują łuki rysunki „odwrócone”. */
  const ocs = (e: Ent, m: M): M => (num(first(e, 230), 1) < 0 ? mul(m, [-1, 0, 0, 1, 0, 0]) : m);

  const emitPoly = (e: Ent, m: M, inherit: number | null, verts: number[], bulges: number[]) => {
    const layer = layerFor(e, inherit);
    const closed = (num(first(e, 70)) & 1) === 1;
    const mm = ocs(e, m);
    const n = verts.length / 2;
    for (let k = 0; k < n - (closed ? 0 : 1); k++) {
      const a = k, b = (k + 1) % n;
      poly(layer, mm, bulgePoints(verts[a * 2], verts[a * 2 + 1], verts[b * 2], verts[b * 2 + 1], bulges[a] ?? 0));
    }
  };

  const emit = (e: Ent, m: M, inherit: number | null, depth: number, stack: string[], top: boolean) => {
    if (num(first(e, 67)) === 1) return; // przestrzeń papieru
    const layer = () => layerFor(e, inherit);
    const g = (c: number, d = 0) => num(first(e, c), d);
    switch (e.type) {
      case "LINE": seg(layer(), m, g(10), g(20), g(11), g(21)); return;
      case "POINT": return;
      case "CIRCLE": poly(layer(), ocs(e, m), arcPoints(g(10), g(20), Math.abs(g(40)), 0, Math.PI * 2)); return;
      case "ARC": {
        const a0 = (g(50) * Math.PI) / 180;
        let a1 = (g(51) * Math.PI) / 180;
        if (a1 <= a0) a1 += Math.PI * 2;
        poly(layer(), ocs(e, m), arcPoints(g(10), g(20), Math.abs(g(40)), a0, a1));
        return;
      }
      case "ELLIPSE": {
        const cx = g(10), cy = g(20), mx = g(11), my = g(21), ratio = g(40, 1);
        const t0 = g(41);
        let t1 = g(42, Math.PI * 2);
        if (t1 <= t0) t1 += Math.PI * 2;
        const rot = Math.atan2(my, mx), ra = Math.hypot(mx, my), rb = ra * ratio;
        const n = arcSteps(ra, t1 - t0), pts: number[] = [];
        for (let i = 0; i <= n; i++) {
          const t = t0 + ((t1 - t0) * i) / n, x = ra * Math.cos(t), y = rb * Math.sin(t);
          pts.push(cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot));
        }
        poly(layer(), ocs(e, m), pts);
        return;
      }
      case "LWPOLYLINE": {
        const verts: number[] = [], bulges: number[] = [];
        for (const [c, v] of e.g) {
          if (c === 10) { verts.push(num(v), 0); bulges.push(0); }
          else if (c === 20 && verts.length) verts[verts.length - 1] = num(v);
          else if (c === 42 && bulges.length) bulges[bulges.length - 1] = num(v);
        }
        emitPoly(e, m, inherit, verts, bulges);
        return;
      }
      case "SPLINE": {
        const fit: number[] = [], ctrl: number[][] = [], knots: number[] = [];
        for (const [c, v] of e.g) {
          if (c === 11) fit.push(num(v), 0);
          else if (c === 21 && fit.length) fit[fit.length - 1] = num(v);
          else if (c === 10) ctrl.push([num(v), 0]);
          else if (c === 20 && ctrl.length) ctrl[ctrl.length - 1][1] = num(v);
          else if (c === 40) knots.push(num(v));
        }
        const pts = ctrl.length >= 2 ? bspline(g(71, 3), knots, ctrl.slice(0, DXF_LIMITS.curvePoints), Math.min(DXF_LIMITS.curvePoints, ctrl.length * 8)) : fit;
        poly(layer(), m, pts, (g(70) & 1) === 1);
        return;
      }
      case "SOLID": case "TRACE": case "3DFACE": {
        const p = [g(10), g(20), g(11), g(21), g(13, g(12)), g(23, g(22)), g(12), g(22)];
        poly(layer(), m, p, true);
        return;
      }
      case "HATCH": emitHatch(e, m, layer()); return;
      case "TEXT": case "ATTRIB": case "MTEXT": {
        if (texts.length >= DXF_LIMITS.texts) return;
        let str = dxfSymbols(e.type === "MTEXT" ? stripMtext(e.g.filter(([c]) => c === 3 || c === 1).map(([, v]) => v).join("")) : (first(e, 1) ?? "").trim());
        str = str.slice(0, DXF_LIMITS.textChars);
        if (!str) return;
        const aligned = e.type !== "MTEXT" && (g(72) !== 0 || g(73) !== 0) && first(e, 11) !== undefined;
        const [x, y] = ap(m, aligned ? g(11) : g(10), aligned ? g(21) : g(20));
        const sy = Math.hypot(m[2], m[3]);
        const rot = (e.type === "MTEXT" && first(e, 11) !== undefined ? (Math.atan2(g(21), g(11)) * 180) / Math.PI : g(50)) + (Math.atan2(m[1], m[0]) * 180) / Math.PI;
        texts.push({ str, x, y, h: Math.abs(g(40, 2.5) * sy) || 2.5, rot, layer: layer() });
        return;
      }
      case "INSERT": case "DIMENSION": {
        const name = (first(e, 2) ?? "").trim();
        const b = blocks.get(name);
        if (!b) return;
        if (depth >= DXF_LIMITS.depth || stack.includes(name)) { warnings.add("Blok wstawia sam siebie albo jest zagnieżdżony za głęboko — pominięty."); return; }
        const inheritLayer = layer();
        if (e.type === "DIMENSION") { emitList(b.ents, m, inheritLayer, depth + 1, [...stack, name], false); return; }
        const sx = g(41, 1) || 1, sy = g(42, 1) || 1, rot = (g(50) * Math.PI) / 180;
        const cols = Math.max(1, Math.trunc(g(70, 1))), rows = Math.max(1, Math.trunc(g(71, 1)));
        if (cols * rows > DXF_LIMITS.minsert) { warnings.add("MINSERT ma za dużo kopii — pominięty."); return; }
        const dx = g(44), dy = g(45);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const cos = Math.cos(rot), sin = Math.sin(rot);
            const ox = g(10) + (c * dx * cos - r * dy * sin), oy = g(20) + (c * dx * sin + r * dy * cos);
            const local: M = mul(mul([1, 0, 0, 1, ox, oy], [cos, sin, -sin, cos, 0, 0]), mul([sx, 0, 0, sy, 0, 0], [1, 0, 0, 1, -b.bx, -b.by]));
            const mm = mul(ocs(e, m), local);
            if (top && inserts.length < DXF_LIMITS.inserts) { const [ix, iy] = ap(m, ox, oy); inserts.push({ name, x: ix, y: iy }); }
            emitList(b.ents, mm, inheritLayer, depth + 1, [...stack, name], false);
          }
        }
        return;
      }
      default: return;
    }
  };

  /** Kreskowanie: tylko obrys (ścieżki-polilinie z „bulge” oraz krawędzie: odcinki i łuki). */
  const emitHatch = (e: Ent, m: M, layer: number) => {
    const g = e.g;
    let i = g.findIndex(([c]) => c === 91);
    if (i < 0) return;
    const paths = Math.min(1000, Math.trunc(num(g[i][1])));
    i++;
    const take = (code: number) => { while (i < g.length && g[i][0] !== code) i++; return i < g.length ? num(g[i++][1]) : 0; };
    for (let p = 0; p < paths && i < g.length; p++) {
      const type = Math.trunc(take(92));
      if (type & 2) {
        const hasBulge = take(72) !== 0, closed = take(73) !== 0, n = Math.min(10_000, Math.trunc(take(93)));
        const verts: number[] = [], bulges: number[] = [];
        for (let k = 0; k < n; k++) { verts.push(take(10), take(20)); bulges.push(hasBulge ? take(42) : 0); }
        for (let k = 0; k < n - (closed ? 0 : 1); k++) {
          const a = k, b = (k + 1) % n;
          poly(layer, m, bulgePoints(verts[a * 2], verts[a * 2 + 1], verts[b * 2], verts[b * 2 + 1], bulges[a]));
        }
      } else {
        const n = Math.min(10_000, Math.trunc(take(93)));
        for (let k = 0; k < n && i < g.length; k++) {
          const et = Math.trunc(take(72));
          if (et === 1) seg(layer, m, take(10), take(20), take(11), take(21));
          else if (et === 2) {
            const cx = take(10), cy = take(20), r = take(40);
            let a0 = (take(50) * Math.PI) / 180, a1 = (take(51) * Math.PI) / 180;
            const ccw = take(73) !== 0;
            if (!ccw) { [a0, a1] = [-a0, -a1]; }
            if (a1 <= a0) a1 += Math.PI * 2;
            poly(layer, m, arcPoints(cx, cy, Math.abs(r), a0, a1));
          } else return; // elipsy i splajny w obrysie — pomijamy resztę ścieżek tego kreskowania
        }
      }
    }
  };

  emitList(model, ID, null, 0, [], true);

  // --- zasięg i przesunięcie ---
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of raw) {
    for (let i = 0; i < r.length; i += 2) {
      const x = r[i], y = r[i + 1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  for (const t of texts) { minX = Math.min(minX, t.x); maxX = Math.max(maxX, t.x); minY = Math.min(minY, t.y); maxY = Math.max(maxY, t.y); }
  if (!Number.isFinite(minX)) { minX = minY = 0; maxX = maxY = 1; }
  const segs = raw.map((r) => {
    const f = new Float32Array(r.length);
    for (let i = 0; i < r.length; i += 2) { f[i] = r[i] - minX; f[i + 1] = r[i + 1] - minY; }
    return f;
  });
  return { layers, segs, texts, inserts, minX, minY, maxX, maxY, insunits, warnings: [...warnings] };
}

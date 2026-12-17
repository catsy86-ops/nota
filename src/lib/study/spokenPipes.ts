import { fittingKey } from "./fittings";
import { PIPE_CM_MAX, PIPE_NAME_MAX, PIPES_MAX, type Pipe } from "./pipes";
import { fold, wordsToDigits } from "./spokenFittings";

/**
 * Rury z dyktowania (B2.7 planu końcowego): „pex 16 dwadzieścia cztery metry, rura 20 dwanaście i pół metra, 110 trzy
 * metry” → lista rur z długością. Wzór `spokenFittings.ts` (cyfry albo słowa, pozycje rozdzielone przecinkiem,
 * średnikiem, „i”/„oraz”/„plus” — „i pół” to pół metra, nie nowa pozycja). Czysta funkcja.
 *
 * Zasady:
 * - metry: liczba przed „m/metr/metry/metrów/metra”, a bez słowa — ostatnia z co najmniej dwóch liczb;
 * - „i pół” / „pół” po metrach dodaje 0,5 m; „24,5” i „24 przecinek 5” to ułamek;
 * - nazwa: słowa i pierwsza liczba (średnica); sama średnica („16 dziesięć metrów”) to „Rura 16”;
 * - nazwa znana z poprzednich wpisów (ta sama średnica i słowo) przyjmuje jej pisownię.
 */
const METER_WORD = /^(m|mb|metr|metry|metrow|metra|metrami)$/;

function parseSegment(segment: string): Pipe | null {
  const words = wordsToDigits(segment.replace(/(\d)\s*,\s*(\d)/g, "$1.$2").replace(/(\d)\s+przecinek\s+(\d)/gi, "$1.$2"))
    .replace(/(\d)(m|mb)\b/g, "$1 $2")
    // „12 pół” (z „dwanaście i pół”) to 12,5.
    .replace(/(\d+)\s+pół(?=\s|$)/g, (_, n: string) => String(Number(n) + 0.5))
    .split(/\s+/)
    .filter((w) => w && w !== "fi" && w !== "po");
  const isNum = (w: string) => /^\d+(\.\d+)?$/.test(w);
  let meters: number | null = null;
  for (let i = 0; i < words.length - 1; i++) {
    if (isNum(words[i]) && METER_WORD.test(fold(words[i + 1]))) { meters = Number(words[i]); words.splice(i, 2); break; }
  }
  if (meters === null && words.filter(isNum).length >= 2 && isNum(words[words.length - 1])) meters = Number(words.pop());
  if (meters === null) return null;
  const rest = words.filter((w) => !METER_WORD.test(fold(w)) && fold(w) !== "i");
  if (!rest.length) return null;
  const hasWord = rest.some((w) => /\p{L}/u.test(w));
  const raw = (hasWord ? rest : ["rura", ...rest]).join(" ");
  const name = (raw.charAt(0).toLocaleUpperCase("pl") + raw.slice(1)).slice(0, PIPE_NAME_MAX).trim();
  const cm = Math.round(meters * 100);
  return name && cm >= 1 && cm <= PIPE_CM_MAX ? { name, cm } : null;
}

/** Znana nazwa dla podyktowanej: ten sam klucz, albo ta sama średnica i wszystkie słowa podyktowanej w znanej. */
function knownName(name: string, known: readonly string[]): string {
  const key = fittingKey(name);
  const exact = known.find((k) => fittingKey(k) === key);
  if (exact) return exact;
  const words = fold(name).split(/\s+/);
  const nums = words.filter((w) => /^\d/.test(w));
  const letters = words.filter((w) => !/^\d/.test(w) && w !== "rura");
  return known.find((k) => {
    const kf = fold(k).replace(/×/g, " ");
    return nums.every((n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(kf)) && letters.every((w) => kf.includes(w));
  }) ?? name;
}

export function parseSpokenPipes(text: string, known: readonly string[] = []): Pipe[] {
  const out: Pipe[] = [];
  // Przecinek dziesiętny między cyframi nie dzieli pozycji; „i pół” nie dzieli pozycji.
  const safe = text.replace(/(\d)\s*,\s*(\d)/g, "$1.$2").replace(/\s+i\s+pół(?=\s|$)/gi, " pół");
  for (const seg of safe.split(/[,;\n]+|\.(?!\d)|\s+(?:i|oraz|plus|a także)\s+/i)) {
    const p = parseSegment(seg.trim());
    if (!p) continue;
    const name = knownName(p.name, known);
    const same = out.find((x) => fittingKey(x.name) === fittingKey(name));
    if (same) same.cm = Math.min(PIPE_CM_MAX, same.cm + p.cm);
    else out.push({ name, cm: p.cm });
  }
  return out;
}

/** Dokłada podyktowane rury: ta sama nazwa sumuje długość, nowe na koniec (do `PIPES_MAX`); pusty wiersz bierze pierwszą. */
export function mergePipes(current: readonly Pipe[], added: readonly Pipe[]): Pipe[] {
  const out = current.map((p) => ({ ...p }));
  for (const a of added) {
    const same = out.find((p) => p.name.trim() && fittingKey(p.name) === fittingKey(a.name));
    if (same) same.cm = Math.min(PIPE_CM_MAX, same.cm + a.cm);
    else if (out.length < PIPES_MAX) {
      const blank = out.find((p) => !p.name.trim());
      if (blank) { blank.name = a.name; blank.cm = a.cm; } else out.push({ ...a });
    }
  }
  return out;
}

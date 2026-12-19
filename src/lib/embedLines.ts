/**
 * Które linie treści są osadzeniami `![[…]]`. Osobny moduł bez zależności: korzysta z niego też liczenie obrazów
 * w `yjsStore` (paczka startowa), a `embeds.ts` ciągnąłby za sobą bloki i linki.
 */

/**
 * Osadzenie zajmujące całą linię (bez innego tekstu): cel `![[cel]]` albo `null`. Jedna reguła dla czytnika, podglądu
 * na żywo i obrazów w treści (B2.2) — osadzenie w środku zdania zostaje tekstem.
 */
export function embedLineTarget(line: string): string | null {
  const m = /^\s*!\[\[([^[\]\n]+)\]\]\s*$/.exec(line);
  return m ? m[1] : null;
}

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

/** `embedLineTarget` dla każdej linii treści, z pominięciem bloków kodu ``` i ~~~ (tak jak podgląd na żywo). */
export function embedLineTargets(lines: readonly string[]): (string | null)[] {
  let fence: string | null = null;
  return lines.map((line) => {
    const mark = FENCE_RE.exec(line)?.[1];
    if (fence !== null) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
      return null;
    }
    if (mark) { fence = mark; return null; }
    return embedLineTarget(line);
  });
}

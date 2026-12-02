import type { CSSProperties } from "react";

/**
 * Cząstki ruchomego tła: bąbelki Hydrauliki i płatki Wiśni (wiosną więcej). Ładowane leniwie z `PaperBackdrop` (jak deszcz Matrycy),
 * bo potrzebne są tylko w dwóch stylach — tablice pozycji nie obciążają wejściowego JS (budżet w `e2e/bundle.spec.ts`).
 * Ruch jest w CSS (`hydraulika.css`, `wisnia.css`); ukryta karta, ograniczony ruch i „ciche” tło go zatrzymują.
 */

/** Pozycje bąbelków: lewa krawędź, średnica, czas wznoszenia, opóźnienie, dryf w poziomie. */
const BUBBLES = [
  { left: "6%", d: 10, t: 11, delay: -2, x: 6 },
  { left: "17%", d: 6, t: 8, delay: -5, x: -4 },
  { left: "29%", d: 14, t: 13, delay: -1, x: 8 },
  { left: "44%", d: 8, t: 9, delay: -7, x: -6 },
  { left: "58%", d: 12, t: 12, delay: -3, x: 4 },
  { left: "71%", d: 7, t: 10, delay: -9, x: -8 },
  { left: "84%", d: 11, t: 14, delay: -4, x: 6 },
  { left: "93%", d: 9, t: 9, delay: -6, x: -5 },
];

/** Płatki Wiśni: lewa krawędź, wysokość przy ograniczonym ruchu, czas, opóźnienie, znos. */
const PETALS = [
  { left: "8%", y: "12%", t: 24, delay: -3, x: 60 },
  { left: "21%", y: "48%", t: 19, delay: -11, x: -40 },
  { left: "34%", y: "26%", t: 28, delay: -7, x: 80 },
  { left: "47%", y: "70%", t: 21, delay: -16, x: -50 },
  { left: "59%", y: "8%", t: 26, delay: -1, x: 70 },
  { left: "70%", y: "56%", t: 18, delay: -9, x: -30 },
  { left: "82%", y: "34%", t: 30, delay: -20, x: 90 },
  { left: "93%", y: "80%", t: 22, delay: -5, x: -60 },
  // Wiosną (plan motywów 7.2) — tylko przy `html[data-season="spring"]`, poza nią ukryte w `wisnia.css`.
  { left: "14%", y: "62%", t: 23, delay: -14, x: 50, spring: true },
  { left: "40%", y: "18%", t: 27, delay: -4, x: -70, spring: true },
  { left: "65%", y: "88%", t: 20, delay: -12, x: 40, spring: true },
  { left: "88%", y: "44%", t: 25, delay: -18, x: -45, spring: true },
];

export default function BackdropParticles({ kind }: { kind: "bubbles" | "petals" }) {
  if (kind === "bubbles") {
    return (
      <span className="hydro-bubbles">
        {BUBBLES.map((b, i) => (
          <span
            key={i}
            className="hydro-bubble"
            style={{
              left: b.left,
              width: b.d,
              height: b.d,
              animationDuration: `${b.t}s`,
              animationDelay: `${b.delay}s`,
              "--x": `${b.x}px`,
            } as CSSProperties}
          />
        ))}
      </span>
    );
  }
  return (
    <span className="blossom-petals">
      {PETALS.map((p, i) => (
        <span
          key={i}
          className={"spring" in p ? "blossom-petal blossom-petal--spring" : "blossom-petal"}
          style={{ left: p.left, "--y": p.y, "--t": `${p.t}s`, "--d": `${p.delay}s`, "--x": `${p.x}px` } as CSSProperties}
        />
      ))}
    </span>
  );
}

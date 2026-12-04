#!/usr/bin/env node
// Wyniki rozmów o gotowości do zapłaty (docs/plan-monetyzacja-2026-12-04.md, §5–§6).
// Użycie: node scripts/monetyzacja-wyniki.mjs [docs/monetyzacja/wyniki.csv]
// Liczy per segment: średnie punkty funkcji (lider / wypełniacz / zabójca), krzywą akceptacji ceny
// (nie średnią — szukaj urwisk), odsetek piątek i czwórek per wariant ceny oraz kryteria „nie sprzedajemy”.
import { readFileSync } from "node:fs";

const FEATURES = {
  F1: "Dziennik z dyktowaniem", F2: "Braki i hurtownia", F3: "Protokół z podpisem", F4: "Raport dla szefa",
  F5: "Wycena → faktura KSeF", F6: "Zaliczki, należności", F7: "Ekipa na budowie", F8: "Przypomnienia",
};
/** Liderzy z hipotezy (§4) — kryterium 2 z §6: razem co najmniej połowa punktów. */
const LEADERS = ["F3", "F4", "F5", "F6"];
const PRICE_POINTS = [19, 29, 39, 49, 59, 79, 99, 119, 149, 199];

export function parse(text) {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (lines.length < 2) return [];
  const head = lines[0].split(";");
  return lines.slice(1).map((l) => {
    const cells = l.split(";");
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? "").trim()]));
  });
}

const num = (v) => (v === "" || v === undefined ? null : Number(String(v).replace(",", ".")));
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");

export function analyze(rows) {
  const out = {};
  for (const seg of ["S1", "S2", "S3"]) {
    const rs = rows.filter((r) => r.segment === seg);
    if (!rs.length) continue;
    const points = Object.fromEntries(Object.keys(FEATURES).map((f) => [f, mean(rs.map((r) => num(r[f])).filter((x) => x !== null))]));
    const leaderShare = mean(rs.map((r) => LEADERS.reduce((s, f) => s + (num(r[f]) ?? 0), 0)));
    // Krzywa: jaki odsetek uznaje cenę za co najwyżej „zawahałbym się” (czyli jeszcze może zapłacić) i za „w porządku”.
    const curve = PRICE_POINTS.map((p) => ({
      price: p,
      ok: rs.filter((r) => num(r.cena_ok) !== null && p <= num(r.cena_ok)).length,
      maybe: rs.filter((r) => num(r.cena_wahanie) !== null && p <= num(r.cena_wahanie)).length,
      n: rs.filter((r) => num(r.cena_ok) !== null).length,
    }));
    const byVariant = Object.fromEntries(["A", "B", "C"].map((v) => {
      const vs = rs.filter((r) => r.wariant === v && num(r.skala_1_5) !== null);
      return [v, { n: vs.length, fives: vs.filter((r) => num(r.skala_1_5) === 5).length, fours: vs.filter((r) => num(r.skala_1_5) === 4).length }];
    }));
    // Kryterium 1 (§6): 4–5 na skali przy własnej cenie „w porządku” — przybliżenie: 4–5 przy wariancie nie droższym niż ich cena.
    const top = rs.filter((r) => (num(r.skala_1_5) ?? 0) >= 4).length;
    out[seg] = {
      n: rs.length, points, leaderShare, curve, byVariant,
      topBox: { top, n: rs.filter((r) => num(r.skala_1_5) !== null).length },
      trial: rs.filter((r) => r.test_miesiac === "tak").length,
      prepay: rs.filter((r) => r.zaplata_z_gory === "tak").length,
      choice: { X: rs.filter((r) => r.albo_albo === "X").length, Y: rs.filter((r) => r.albo_albo === "Y").length },
    };
  }
  return out;
}

function report(res) {
  const lines = [];
  for (const [seg, r] of Object.entries(res)) {
    lines.push(`\n== ${seg} (rozmowy: ${r.n}${r.n < 10 ? " — mało, wyniki tylko kierunkowe" : ""}) ==`);
    lines.push("Punkty (średnio na 100):");
    for (const [f, label] of Object.entries(FEATURES)) {
      const p = r.points[f];
      const tag = p === null ? "" : p >= 20 ? "  ← lider?" : p < 5 ? "  ← wypełniacz/zabójca?" : "";
      lines.push(`  ${f} ${label.padEnd(24)} ${p === null ? "—" : p.toFixed(1)}${tag}`);
    }
    lines.push(`Liderzy z hipotezy (F3–F6) razem: ${r.leaderShare === null ? "—" : r.leaderShare.toFixed(0)} pkt (kryterium: ≥ 50)`);
    lines.push("Krzywa ceny (zł/mies. → „w porządku” / „jeszcze może zapłacić”):");
    for (const c of r.curve) lines.push(`  ${String(c.price).padStart(4)} zł  ${pct(c.ok, c.n).padStart(4)} / ${pct(c.maybe, c.n).padStart(4)}`);
    lines.push("Skala 1–5 według wariantu (piątki / czwórki):");
    for (const [v, s] of Object.entries(r.byVariant)) lines.push(`  ${v}: ${s.n ? `${s.fives}/${s.n} piątek, ${s.fours}/${s.n} czwórek` : "—"}`);
    lines.push(`4–5 na skali: ${pct(r.topBox.top, r.topBox.n)} (kryterium: ≥ 33%)`);
    lines.push(`Test przez miesiąc: ${r.trial}/${r.n}; zapłata z góry: ${r.prepay}/${r.n}; albo-albo X/Y: ${r.choice.X}/${r.choice.Y}`);
  }
  const s1 = res.S1, s3 = res.S3;
  const fail = (r) => r && r.topBox.n > 0 && r.topBox.top / r.topBox.n < 1 / 3;
  lines.push("\n== Kryteria „nie sprzedajemy” (§6) ==");
  lines.push(`1. < 1/3 z 4–5 w S1 i S3: ${fail(s1) && fail(s3) ? "SPEŁNIONE — nie sprzedawać" : "nie"}`);
  const weak = [s1, s3].filter(Boolean).every((r) => r.leaderShare !== null && r.leaderShare < 50);
  lines.push(`2. Liderzy < 50 pkt: ${weak ? "SPEŁNIONE — szukać innej perły" : "nie"}`);
  const noTrial = [s1, s3].filter(Boolean).every((r) => r.trial === 0);
  lines.push(`3. Nikt nie chce testu: ${noTrial ? "SPEŁNIONE — zainteresowanie grzecznościowe" : "nie"}`);
  return lines.join("\n");
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop());
if (isMain) {
  const file = process.argv[2] ?? "docs/monetyzacja/wyniki.csv";
  const rows = parse(readFileSync(file, "utf8"));
  if (!rows.length) {
    console.log(`Brak rozmów w ${file} — dopisz wiersze według arkusza (docs/monetyzacja/arkusz-rozmowy.md).`);
    process.exit(0);
  }
  console.log(report(analyze(rows)));
}

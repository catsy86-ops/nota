import { describe, expect, it } from "vitest";
import { catalogFittings, catalogPipes, SYSTEMS } from "./catalog";
import { docWordsIn } from "./docWordsIn";
import { PL_WORDS } from "./docWords";
import { FITTING_SUGGESTIONS } from "./fittings";
import { jobUntranslated } from "./jobLang";
import type { JournalEntry } from "./journalEntry";
import { orderText, supplierOrderText, wholesaleText } from "./order";
import { PIPE_SUGGESTIONS } from "./pipes";
import { buildJournalReport, reportText } from "./report";
import { DEFAULT_SHIFT_TYPES } from "@/lib/shifts/model";
import { MATERIAL_UNITS, WORK_UNITS } from "@/lib/units";
import { TRADE_IDS, tradePack } from "./trades/registry";

const FOREIGN = ["de", "en"] as const;
const POLISH = /[ąćęłńśźż]/i;
const at = (d: number, h = 8) => new Date(2026, 9, d, h).getTime();

describe("nazwy z katalogu", () => {
  const names = [
    ...FITTING_SUGGESTIONS, ...PIPE_SUGGESTIONS,
    ...SYSTEMS.flatMap((s) => [...catalogPipes(s.id), ...s.sizes.flatMap((size) => catalogFittings(s.id, size))]),
    ...TRADE_IDS.flatMap((id) => {
      const p = tradePack(id);
      return [...(p.material.pieceGroups ?? []), ...(p.material.lengthGroups ?? [])].flatMap((g) => g.items)
        .concat(p.kits.flatMap((k) => [...k.fittings, ...k.pipes].map((x) => x.name)));
    }),
  ];
  it("każda ma tłumaczenie i zachowuje wymiar", () => {
    for (const lang of FOREIGN) {
      const left = new Set<string>();
      const w = docWordsIn(lang, left);
      for (const n of names) {
        const out = w.material(n);
        expect(out).not.toMatch(POLISH);
        expect(out.replace(/\D/g, ""), n).toBe(n.replace(/\D/g, ""));
      }
      expect([...left]).toEqual([]);
    }
  });

  it("kolano w kanalizacji to co innego niż w wodzie; własna nazwa zostaje i jest zgłoszona", () => {
    const left = new Set<string>();
    const w = docWordsIn("de", left);
    expect(["Kolano 16", "Kolano 110/87°", "Kolano PP 20/45°", "Trójnik 110/87°", "Złączka 16", "Złączka 3-przewodowa"].map(w.material))
      .toEqual(["Winkel 16", "Abwasserbogen 110/87°", "PP-Winkel 20/45°", "Abwasserabzweig 110/87°", "Kupplung 16", "Verbindungsklemme 3-Leiter"]);
    expect(docWordsIn("en").material("Przewód YDYp 3×2,5")).toBe("Flat installation cable YDYp 3×2.5");
    expect(w.material("Kolano od Marka")).toBe("Kolano od Marka");
    expect([...left]).toEqual(["Kolano od Marka"]);
  });

  it("jednostki, zmiany i nagłówki materiału nie zostają po polsku", () => {
    for (const lang of FOREIGN) {
      const left = new Set<string>();
      const w = docWordsIn(lang, left);
      for (const u of [...WORK_UNITS, ...MATERIAL_UNITS, "usł."]) w.unit(u);
      for (const t of DEFAULT_SHIFT_TYPES) w.name(`${t.name} ${t.start}–${t.end}`);
      for (const id of TRADE_IDS) { const m = tradePack(id).material; w.title(m.pieces.title); w.title(m.lengths.title); }
      expect([...left]).toEqual([]);
    }
    const w = docWordsIn("de");
    expect(w.name("Budowa 07:00–17:00")).toBe("Baustelle 07:00–17:00");
    expect(w.amount("5 szt.")).toBe("5 Stk.");
    expect(docWordsIn("en").amount("2,5 m")).toBe("2.5 m");
    expect([w.title("Osprzęt"), w.name("Osprzęt")]).toEqual(["Elektroinstallationsmaterial", "Schalter und Steckdosen"]);
  });

  it("polski to te same słowa co w aplikacji", () => expect(docWordsIn("pl")).toBe(PL_WORDS));
});

const base = { topic: "t", site: "Musterweg 5", siteId: "s", checked: [], images: [] };
const journal: JournalEntry[] = [
  { ...base, id: "a", at: at(14), kind: "ok", text: "", fittings: [{ name: "Kolano 16", qty: 4 }], pipes: [{ name: "Rura PEX 16×2", cm: 2450 }], stage: "woda" },
  { ...base, id: "b", at: at(14, 9), kind: "ok", text: "", test: { medium: "water", bar: 6, minutes: 30, drop: 0, ok: true } },
  { ...base, id: "c", at: at(15), kind: "problem", text: "Brak zaworu\nzadzwonić", geo: { lat: 52.5, lng: 13.4, acc: 1500 } as JournalEntry["geo"] },
  { ...base, id: "d", at: at(15, 9), kind: "problem", text: "Cieknie", resolved: at(16), solution: "Nowa uszczelka" },
];
const card = {
  name: "Musterweg 5", address: "Musterweg 5", investor: "Max Mustermann", orderedAt: at(1), trade: "hydraulik" as const,
  stages: [{ id: "woda", name: "Rozprowadzenie wody", done: at(14) }, { id: "x", name: "Mój etap" }],
  shortages: [{ id: "1", text: "Trójnik 16", qty: "5 szt.", status: "missing" as const, at: at(14) }, { id: "2", text: "Silikon", status: "ordered" as const, changed: at(14), due: at(16), at: at(14) }],
  hours: [{ id: "2026-10-14", minutes: 480 }],
};
const report = () => buildJournalReport(journal, { siteId: "s", siteCard: card as never, from: "2026-10-14", to: "2026-10-15", topicTitle: () => "Próba szczelności wody", today: "2026-10-16" });

describe("raport", () => {
  it.each(FOREIGN)("%s: poza zgłoszonymi tekstami nic nie zostaje po polsku", (lang) => {
    const left = new Set<string>();
    const text = reportText(report(), docWordsIn(lang, left));
    expect([...left]).toEqual(["Brak zaworu\nzadzwonić", "Cieknie", "Nowa uszczelka", "Mój etap", "Silikon"]);
    const rest = [...left].flatMap((s) => s.split("\n")).reduce((s, x) => s.replaceAll(x, ""), text);
    expect(rest).not.toMatch(POLISH);
    expect(rest).not.toMatch(/\b(temat|etap|szt|wpis|Praca|suma|brakuje)\b/);
  });

  it("po niemiecku", () => {
    const text = reportText(report(), docWordsIn("de"));
    expect(text).toContain("# Baustellenbericht: Musterweg 5 — 14.–15. Oktober 2026");
    expect(text).toContain("## Mittwoch, 14. Oktober");
    expect(text).toContain("Arbeitszeit: Stunden auf der Baustelle · 8 h");
    expect(text).toContain("Formstücke: Winkel 16 × 4");
    expect(text).toContain("- PEX-Rohr 16×2: 24,5 m");
    expect(text).toContain("- T-Stück 16: 5 Stk. — fehlt");
    expect(text).toContain("Karte (±1,5 km)");
  });

  it("po angielsku", () => {
    const text = reportText(report(), docWordsIn("en"));
    expect(text).toContain("4 entries · progress: 1/2 stages · working time: 8 h");
    expect(text).toContain("## Wednesday, 14 October");
    expect(text).toContain("- PEX pipe 16×2: 24.5 m");
    expect(text).toContain("Problem resolved 16 Oct");
  });
});

describe("zamówienie", () => {
  const order = { items: [{ name: "Kolano 16", qty: 4 }], pipes: [{ name: "Rura PEX 16×2", cm: 2450 }], entries: 1, since: at(1) };
  const missing = card.shortages.slice(0, 1) as never;
  it("budowa i hurtownia po niemiecku, bez dopisku „Liczone od”", () => {
    const w = docWordsIn("de");
    expect(orderText("Musterweg 5", order, "hydraulik", w)).toBe("Bestellung — Musterweg 5\n- Winkel 16: 4 Stk.\n- PEX-Rohr 16×2: 24,5 m");
    expect(supplierOrderText("Musterweg 5", order, missing, "hydraulik", w))
      .toBe("Bestellung — Musterweg 5\nFehlendes Material:\n- T-Stück 16: 5 Stk.\nRohre:\n- PEX-Rohr 16×2: 24,5 m\nFormstücke:\n- Winkel 16: 4 Stk.");
    expect(wholesaleText([{ siteId: "s", siteName: "Musterweg 5", order, missing }], [{ name: "Złączka 16", qty: 2, unit: "szt." }], w))
      .toBe("Bestellung\n\nFür die Baustelle: Musterweg 5\n- T-Stück 16: 5 Stk.\n- PEX-Rohr 16×2: 24,5 m\n- Winkel 16: 4 Stk.\n\nFür das Fahrzeug:\n- Kupplung 16: 2 Stk.");
  });
});

describe("wycena", () => {
  const item = (id: string, name: string, unit: string) => ({ id, kind: "labor" as const, name, qty: 1, unit, price: 100, order: 0 });
  it("pozycje złożone przez aplikację się tłumaczą, własne są zgłoszone", () => {
    const w = docWordsIn("de");
    expect(w.item("Umywalka — punkt")).toBe("Waschtisch — Anschluss");
    expect(w.item("Roboty dodatkowe: zawór (wg stawki)")).toBe("Zusatzarbeiten: zawór (nach Stundensatz)");
    expect(w.money(1230.5)).toBe("1.230,50 PLN");
    expect(docWordsIn("en").money(1230.5)).toBe("1,230.50 PLN");
    expect(w.money(1230.5, "EUR")).toBe("1.230,50 €");
    expect(docWordsIn("en").money(1230.5, "EUR")).toBe("€1,230.50");
    expect(docWordsIn("pl").money(1230.5, "EUR")).toBe("1230,50 €");
    const job = { items: [item("1", "Umywalka — punkt", "pkt"), item("2", "Montaż kabiny", "rolka")], scope: "Remont łazienki" } as never;
    expect(jobUntranslated(job, "de")).toEqual(["Remont łazienki", "Montaż kabiny", "rolka"]);
    expect(jobUntranslated(job, "pl")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import type { JournalEntry } from "./yStudy";
import { orderCutoff, orderText, sharedSupplierPhone, siteOrder, supplierOrderText, whatsappOrderUrl, wholesaleGroups, wholesaleText } from "./order";
import { markMissingOrdered, type Shortage } from "./shortages";
import { cleanSite, siteKey } from "./sites";

const day = (d: number, h = 12) => new Date(2026, 9, d, h).getTime();
const entry = (id: string, at: number, fittings: JournalEntry["fittings"], site = "Dom Kowalski", siteId?: string): JournalEntry => ({
  id, at, kind: "ok", topic: null, text: "montaż", site, siteId, checked: [], images: [], fittings,
});

const SITE = siteKey("Dom Kowalski");

describe("siteOrder — kształtki do zamówienia", () => {
  it("sumuje kształtki wszystkich wpisów budowy, od największej liczby", () => {
    const journal = [
      entry("a", day(1), [{ name: "Kolano 16", qty: 4 }, { name: "Trójnik 16", qty: 1 }]),
      entry("b", day(2), [{ name: "kolano 16", qty: 2 }]),
    ];
    const o = siteOrder(journal, SITE);
    expect(o.items).toEqual([{ name: "Kolano 16", qty: 6 }, { name: "Trójnik 16", qty: 1 }]);
    expect(o.entries).toBe(2);
    expect(o.since).toBeNull();
  });

  it("wpis z datą wsteczną, zapisany po zamówieniu, nadal trafia do następnego zamówienia (W5)", () => {
    const ordered = day(10);
    const journal = [
      { ...entry("wstecz", day(8), [{ name: "Kolano 16", qty: 5 }]), added: day(11) }, // data z przed zamówienia, zapisany po nim
      { ...entry("przed", day(8), [{ name: "Kolano 16", qty: 7 }]), added: day(9) }, // naprawdę sprzed zamówienia
      entry("stary-bez-added", day(8), [{ name: "Kolano 16", qty: 1 }]), // wpis sprzed pola: liczony od daty
    ];
    const o = siteOrder(journal, SITE, { orderedAt: ordered });
    expect(o.items).toEqual([{ name: "Kolano 16", qty: 5 }]);
  });

  it("nie liczy wpisów sprzed ostatniego zamówienia", () => {
    const journal = [
      entry("stary", day(1), [{ name: "Kolano 16", qty: 10 }]),
      entry("nowy", day(5), [{ name: "Kolano 16", qty: 3 }]),
    ];
    const o = siteOrder(journal, SITE, { orderedAt: day(3) });
    expect(o.items).toEqual([{ name: "Kolano 16", qty: 3 }]);
    expect(o.entries).toBe(1);
    expect(o.since).toBe(day(3));
  });

  it("wpis z drugiego telefonu sprzed zamówienia, którego ono nie objęło, zostaje na liście (B3)", () => {
    const journal = [
      { ...entry("objęty", day(8), [{ name: "Kolano 16", qty: 7 }]), added: day(8), ordered: day(10) },
      { ...entry("spóźniony", day(9), [{ name: "Kolano 16", qty: 4 }]), added: day(9) },
      { ...entry("dawne zamówienie", day(4), [{ name: "Kolano 16", qty: 1 }]), added: day(4) },
    ];
    const card = { orderedAt: day(10), orderCut: { at: day(10), cut: day(5) } };
    expect(siteOrder(journal, SITE, card).items).toEqual([{ name: "Kolano 16", qty: 4 }]);
  });

  it("zamówienie zrobione potem starszą wersją (inna data niż w granicy) liczy się według czasu (B3)", () => {
    expect(orderCutoff({ orderedAt: day(12), orderCut: { at: day(10), cut: day(5) } })).toBe(day(12));
    expect(orderCutoff({ orderedAt: day(10) })).toBe(day(10));
    expect(orderCutoff({})).toBeUndefined();
  });

  it("wpis dokładnie w chwili zamówienia już jest zamówiony (liczymy tylko nowsze)", () => {
    const o = siteOrder([entry("x", day(3), [{ name: "Kolano 16", qty: 2 }])], SITE, { orderedAt: day(3) });
    expect(o.items).toEqual([]);
    expect(o.entries).toBe(0);
  });

  it("pomija inne budowy i wpisy bez kształtek", () => {
    const journal = [
      entry("inna", day(1), [{ name: "Kolano 16", qty: 9 }], "Blok 4", siteKey("Blok 4")),
      entry("bez", day(2), undefined),
      entry("pusta", day(2), []),
      entry("ta", day(3), [{ name: "Złączka 20", qty: 2 }]),
    ];
    const o = siteOrder(journal, SITE);
    expect(o.items).toEqual([{ name: "Złączka 20", qty: 2 }]);
    expect(o.entries).toBe(1);
  });

  it("wpis z siteId wskazuje budowę, nawet gdy nazwa się różni", () => {
    const o = siteOrder([entry("x", day(1), [{ name: "Trójnik 20", qty: 1 }], "Stara nazwa", "karta-1")], "karta-1");
    expect(o.items).toEqual([{ name: "Trójnik 20", qty: 1 }]);
  });
});

describe("orderText — tekst do wysłania", () => {
  it("wypisuje pozycje i od kiedy liczymy", () => {
    const text = orderText("Dom Kowalski", {
      items: [{ name: "Kolano 16", qty: 6 }, { name: "Trójnik 16", qty: 1 }], pipes: [],
      entries: 2,
      since: null,
    });
    expect(text.split("\n")).toEqual([
      "Zamówienie kształtek — Dom Kowalski",
      "- Kolano 16: 6 szt.",
      "- Trójnik 16: 1 szt.",
      "Liczone od początku budowy.",
    ]);
  });

  it.each([[1, "1 wpis"], [3, "3 wpisy"], [5, "5 wpisów"], [22, "22 wpisy"]])("przy zamówieniu podaje datę i odmienia liczbę wpisów: %i", (entries, label) => {
    const text = orderText("Dom", { items: [{ name: "Kolano 16", qty: 1 }], pipes: [], entries, since: day(3) });
    expect(text).toContain(`Liczone od ${new Date(day(3)).toLocaleDateString("pl-PL")} (${label}).`);
  });

  it("bez pozycji mówi wprost, że nic nie trzeba zamawiać", () => {
    expect(orderText("Dom", { items: [], pipes: [], entries: 0, since: null })).toBe(
      "Zamówienie kształtek — Dom\nNic do zamówienia od ostatniego zamówienia.",
    );
  });
});

describe("cleanSite — zamówienie w karcie", () => {
  const base = { id: "k1", name: "Dom", address: "", investor: "", created: 1 };

  it("zachowuje orderedAt, gdy jest liczbą", () => {
    expect(cleanSite({ ...base, orderedAt: day(4) })?.orderedAt).toBe(day(4));
  });

  it("odrzuca orderedAt, który nie jest liczbą, i nie dopisuje pola", () => {
    const card = cleanSite({ ...base, orderedAt: "wczoraj" });
    expect(card).not.toBeNull();
    expect(card).not.toHaveProperty("orderedAt");
  });
});

describe("whatsappOrderUrl (U7)", () => {
  it("koduje tekst zamówienia w parametrze text, bez numeru odbiorcy", () => {
    const url = whatsappOrderUrl("Zamówienie: kolano 16 — 2 szt.\nTrójnik");
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toBe("Zamówienie: kolano 16 — 2 szt.\nTrójnik");
  });
});

describe("wiadomość do hurtowni: braki i kształtki (1.7 planu Praca 2026-10-24)", () => {
  const list: Shortage[] = [
    { id: "a", text: "Klej PCV", qty: "2 opak.", status: "missing", at: 1 },
    { id: "b", text: "Rura PEX 16", qty: "", status: "missing", at: 2 },
    { id: "c", text: "Zawór", qty: "1", status: "ordered", at: 3 },
  ];

  it("braki „Brakuje” i kształtki w jednym tekście; zamówione braki się nie powtarzają", () => {
    const order = siteOrder([entry("1", day(14), [{ name: "kolano 16", qty: 4 }], "Dom Kowalski", SITE)], SITE);
    expect(supplierOrderText("Dom Kowalski", order, list).split(String.fromCharCode(10))).toEqual([
      "Zamówienie — Dom Kowalski", "Braki:", "- Klej PCV: 2 opak.", "- Rura PEX 16",
      "Kształtki:", "- kolano 16: 4 szt.", "Kształtki liczone od początku budowy.",
    ]);
  });

  it("bez braków — dotychczasowy tekst zamówienia kształtek", () => {
    const order = siteOrder([entry("1", day(14), [{ name: "kolano 16", qty: 4 }], "Dom Kowalski", SITE)], SITE);
    expect(supplierOrderText("Dom Kowalski", order, [])).toBe(orderText("Dom Kowalski", order));
  });

  it("markMissingOrdered zmienia tylko „Brakuje”, z datą zmiany", () => {
    expect(markMissingOrdered(list, 9).map((s) => [s.status, s.changed])).toEqual([["ordered", 9], ["ordered", 9], ["ordered", undefined]]);
  });
});

describe("rury w zamówieniu (H1.1)", () => {
  it("siteOrder sumuje rury od ostatniego zamówienia; wpis z samymi rurami się liczy", () => {
    const journal = [
      { ...entry("a", day(10), undefined), pipes: [{ name: "Rura PEX 16×2", cm: 2000 }] },
      { ...entry("b", day(12), [{ name: "Kolano 16", qty: 2 }]), pipes: [{ name: "rura pex 16×2", cm: 450 }] },
      { ...entry("c", day(5), undefined), pipes: [{ name: "Rura PVC 110", cm: 300 }] },
    ];
    const order = siteOrder(journal, SITE, { orderedAt: day(8) });
    expect(order.pipes).toEqual([{ name: "Rura PEX 16×2", cm: 2450 }]);
    expect(order.entries).toBe(2);
  });

  it("tekst do hurtowni ma rury w metrach, także bez kształtek i braków", () => {
    const order = { items: [], pipes: [{ name: "Rura PEX 16×2", cm: 2450 }], entries: 1, since: null };
    expect(orderText("Dom", order)).toContain("- Rura PEX 16×2: 24,5 m");
    const missing: Shortage[] = [{ id: "s1", text: "Klej", qty: "1", status: "missing", at: day(1) } as Shortage];
    expect(supplierOrderText("Dom", order, missing).split("\n")).toEqual(["Zamówienie — Dom", "Braki:", "- Klej: 1", "Rury:", "- Rura PEX 16×2: 24,5 m"]);
  });
});

describe("H1.4 — jedna lista do hurtowni", () => {
  const shortage = (text: string, status: Shortage["status"]): Shortage => ({ id: text, text, qty: "2 szt.", status, at: day(1) }) as Shortage;
  it("grupy ze wszystkich budów w toku: braki „Brakuje”, kształtki od zamówienia; archiwum i puste pominięte", () => {
    const journal = [
      entry("a", day(1), [{ name: "Kolano 16", qty: 4 }]),
      entry("b", day(2), [{ name: "Trójnik 20", qty: 1 }], "Lipowa 5"),
      entry("c", day(3), [{ name: "Złączka", qty: 9 }], "Stara"),
    ];
    const groups = wholesaleGroups(journal, [
      { id: SITE, name: "Dom Kowalski", shortages: [shortage("Zawór kulowy", "missing"), shortage("Syfon", "ordered")] },
      { id: siteKey("Lipowa 5"), name: "Lipowa 5", orderedAt: day(5) },
      { id: siteKey("Stara"), name: "Stara", archived: day(4) },
      { id: siteKey("Nowa"), name: "Nowa" },
    ]);
    expect(groups.map((g) => g.siteName)).toEqual(["Dom Kowalski"]);
    expect(wholesaleText(groups)).toBe("Zamówienie do hurtowni\n\nNa budowę: Dom Kowalski\n- Zawór kulowy: 2 szt.\n- Kolano 16: 4 szt.");
  });

  it("zamówienie każdej budowy takie samo jak liczone z całego dziennika, także z wpisów bez `siteId`", () => {
    const names = ["Dom Kowalski", "Lipowa 5", ""];
    const journal = Array.from({ length: 30 }, (_, i) => ({
      ...entry(`w${i}`, day(1 + (i % 9)), i % 4 ? [{ name: ["Kolano 16", "kolano 16", "Trójnik"][i % 3], qty: 1 + (i % 5) }] : undefined, names[i % 3], i % 7 ? undefined : "karta"),
      ...(i % 5 ? {} : { pipes: [{ name: "PEX 16", cm: 100 + i }] }),
    }));
    const sites = [{ id: SITE, name: "Dom Kowalski", orderedAt: day(3) }, { id: siteKey("Lipowa 5"), name: "Lipowa 5" }, { id: "karta", name: "Karta" }];
    expect(wholesaleGroups(journal, sites).map((g) => g.order)).toEqual(sites.map((s) => siteOrder(journal, s.id, s)));
  });

  it("numer hurtowni: wspólny dla budów albo żaden", () => {
    expect(sharedSupplierPhone(["600 100 200", "+48600100200", undefined])).toBe("48600100200");
    expect(sharedSupplierPhone(["600100200", "700100200"])).toBeUndefined();
    expect(sharedSupplierPhone([undefined])).toBeUndefined();
  });
});

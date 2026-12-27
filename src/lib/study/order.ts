import { dateLocal } from "@/lib/dateFormat";
import { pluralPl } from "@/lib/plural";
import type { JournalEntry } from "./journalEntry";
import { entrySiteId } from "./sites";
import { sumFittings, type Fitting } from "./fittings";
import { metersLabel, sumPipes, type Pipe } from "./pipes";
import { normalizePhone } from "./boss";
import type { Shortage } from "./shortages";
import { BASE_TRADE, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Zamówienie kształtek dla budowy (punkt „Do zamówienia” w karcie budowy). Liczy kształtki
 * zużyte od ostatniego zamówienia (`orderedAt` karty; wpis liczy się od chwili zapisu `added`, więc wpis z datą wsteczną, dodany po zamówieniu, nie ginie), a nie od początku budowy — inaczej lista
 * rosłaby bez końca i nie mówiłaby, czego jeszcze brakuje. Czysta funkcja, bez Yjs i bez UI.
 */

export interface SiteOrder {
  /** Suma sztuk per nazwa, od największej liczby. Pusta = nic do zamówienia. */
  items: Fitting[];
  /** Rury (cm) od ostatniego zamówienia, od najdłuższej (H1.1). Historia zamówień ich nie zapisuje. */
  pipes: Pipe[];
  /** Wpisy z kształtkami albo rurami, z których powstała suma. */
  entries: number;
  /** Od kiedy liczymy (ostatnie zamówienie); `null` = od początku budowy. */
  since: number | null;
}

const hasMaterial = (e: JournalEntry) => (e.fittings?.length ?? 0) > 0 || (e.pipes?.length ?? 0) > 0;

export function siteOrder(journal: readonly JournalEntry[], siteId: string, orderedAt?: number): SiteOrder {
  const after = orderedAt ?? -Infinity;
  const picked = journal.filter((e) => entrySiteId(e) === siteId && (e.added ?? e.at) > after && hasMaterial(e));
  return {
    items: sumFittings(picked.map((e) => e.fittings)),
    pipes: sumPipes(picked.map((e) => e.pipes)),
    entries: picked.length,
    since: orderedAt ?? null,
  };
}

/**
 * Tekst zamówienia do wysłania (SMS, WhatsApp, mail): nazwa budowy, pozycje i od kiedy liczymy.
 * Bez znaczników formatowania — działa w każdym komunikatorze.
 */
export function orderText(siteName: string, order: SiteOrder, trade: TradeId = BASE_TRADE): string {
  const head = `Zamówienie ${tradePack(trade).material.pieces.gen} — ${siteName}`;
  if (order.items.length === 0 && order.pipes.length === 0) return `${head}\nNic do zamówienia od ostatniego zamówienia.`;
  const lines = [...order.items.map((f) => `- ${f.name}: ${f.qty} szt.`), ...pipeLines(order)];
  const since = order.since === null
    ? "Liczone od początku budowy."
    : `Liczone od ${dateLocal(new Date(order.since))} (${order.entries} ${pluralPl(order.entries, ["wpis", "wpisy", "wpisów"])}).`;
  return [head, ...lines, since].join("\n");
}

/** „- Rura PEX 16×2: 24,5 m” — rury w wiadomości do hurtowni. */
const pipeLines = (order: SiteOrder) => order.pipes.map((p) => `- ${p.name}: ${metersLabel(p.cm)}`);

/**
 * Link „wyślij przez WhatsApp” z tekstem zamówienia. Z numerem hurtowni z karty (U7, 2026-10-20)
 * otwiera rozmowę z nią; bez numeru WhatsApp pyta, do kogo wysłać. Numer jest zapisany w karcie budowy
 * (trafia do synchronizacji i kopii — decyzja właściciela).
 */
export const whatsappOrderUrl = (text: string, phone?: string): string => {
  const digits = phone ? normalizePhone(phone) : null;
  return `https://wa.me/${digits ?? ""}?text=${encodeURIComponent(text)}`;
};

/**
 * Jedna wiadomość do hurtowni (1.7 planu Praca 2026-10-24): braki „Brakuje” i kształtki od ostatniego
 * zamówienia. Bez braków — ten sam tekst co `orderText`. Braki „Zamówione” i dostarczone się nie powtarzają.
 */
export function supplierOrderText(siteName: string, order: SiteOrder, shortages: readonly Shortage[], trade: TradeId = BASE_TRADE): string {
  const { pieces, lengths, counted } = tradePack(trade).material;
  const missing = shortages.filter((s) => s.status === "missing");
  if (missing.length === 0) return orderText(siteName, order, trade);
  const lines = [`Zamówienie — ${siteName}`, "Braki:", ...missing.map((s) => `- ${s.text}${s.qty ? `: ${s.qty}` : ""}`)];
  if (order.pipes.length > 0) lines.push(`${lengths.title}:`, ...pipeLines(order));
  if (order.items.length > 0) {
    lines.push(`${pieces.title}:`, ...order.items.map((f) => `- ${f.name}: ${f.qty} szt.`));
    lines.push(order.since === null
      ? `${counted} od początku budowy.`
      : `${counted} od ${dateLocal(new Date(order.since))}.`);
  }
  return lines.join("\n");
}

/** H1.4: co zamówić dla jednej budowy na wspólnej liście do hurtowni. */
export interface WholesaleGroup {
  siteId: string;
  siteName: string;
  order: SiteOrder;
  /** Braki „Brakuje” (zamówione i dostarczone się nie powtarzają). */
  missing: Shortage[];
}

/**
 * H1.4 Jedna lista do hurtowni: braki i kształtki/rury od ostatniego zamówienia ze wszystkich budów
 * w toku (bez archiwum), po jednej grupie na budowę, w kolejności listy budów. Puste budowy pomijane.
 */
export function wholesaleGroups(
  journal: readonly JournalEntry[],
  sites: readonly { id: string; name: string; archived?: number; orderedAt?: number; shortages?: readonly Shortage[] }[],
): WholesaleGroup[] {
  // Wpisy z materiałem pogrupowane raz: `siteOrder` budowy nie przechodzi całego dziennika.
  const bySite = new Map<string, JournalEntry[]>();
  for (const e of journal) {
    if (!hasMaterial(e)) continue;
    const id = entrySiteId(e);
    const list = bySite.get(id);
    if (list) list.push(e); else bySite.set(id, [e]);
  }
  return sites.flatMap((s) => {
    if (s.archived !== undefined) return [];
    const order = siteOrder(bySite.get(s.id) ?? [], s.id, s.orderedAt);
    const missing = (s.shortages ?? []).filter((x) => x.status === "missing");
    return order.items.length || order.pipes.length || missing.length ? [{ siteId: s.id, siteName: s.name, order, missing }] : [];
  });
}

/** Pozycja „Do auta” (H1.3): poniżej minimum w aucie. */
export interface VanBuy { name: string; qty: number; unit: string }

/** Jedna wiadomość do hurtowni z grupami „Na budowę: …” i „Do auta”. */
export function wholesaleText(groups: readonly WholesaleGroup[], van: readonly VanBuy[] = []): string {
  const lines = ["Zamówienie do hurtowni"];
  for (const g of groups) {
    lines.push("", `Na budowę: ${g.siteName}`);
    lines.push(...g.missing.map((s) => `- ${s.text}${s.qty ? `: ${s.qty}` : ""}`));
    lines.push(...pipeLines(g.order));
    lines.push(...g.order.items.map((f) => `- ${f.name}: ${f.qty} szt.`));
  }
  if (van.length > 0) {
    lines.push("", "Do auta:");
    lines.push(...van.map((v) => `- ${v.name}: ${v.qty.toLocaleString("pl-PL", { maximumFractionDigits: 2 })} ${v.unit}`));
  }
  return lines.join("\n");
}

/** Numer hurtowni wspólny dla wszystkich budów z listy; różne numery albo żaden = `undefined` (WhatsApp zapyta). */
export function sharedSupplierPhone(phones: readonly (string | undefined)[]): string | undefined {
  const set = new Set(phones.map((p) => (p ? normalizePhone(p) : null)).filter((p): p is string => !!p));
  return set.size === 1 ? [...set][0] : undefined;
}

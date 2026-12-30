import { dateLocal } from "@/lib/dateFormat";
import { pluralPl } from "@/lib/plural";
import type { JournalEntry } from "./journalEntry";
import { entrySiteId, type SiteCard } from "./sites";
import { fittingKey, sumFittings, type Fitting } from "./fittings";
import { sumPipes, type Pipe } from "./pipes";
import { normalizePhone } from "./boss";
import type { Shortage } from "./shortages";
import { BASE_TRADE, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";
import { PL_WORDS, type DocWords } from "./docWords";

/**
 * Zamówienie kształtek dla budowy (punkt „Do zamówienia” w karcie budowy). Liczy kształtki
 * jeszcze niezamówione, a nie od początku budowy — inaczej lista
 * rosłaby bez końca i nie mówiłaby, czego jeszcze brakuje.
 * Zamówienie oznacza wpisy, które objęło (`ordered`), więc wpis z drugiego telefonu, który dotarł po zamówieniu, zostaje na liście.
 * Zapamiętuje też ich ilości (`orderedMat`): materiał dopisany potem do zamówionego wpisu trafia na listę sam, bez zamówionej części.
 * Wpisy bez oznaczenia sprzed `orderCutoff` (zamówienia ze starszych wersji) liczą się jako zamówione według chwili zapisu `added`. Czysta funkcja, bez Yjs i bez UI.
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

/** Pola karty, od których zależy, co już zamówiono. */
export type OrderedCard = Pick<SiteCard, "orderedAt" | "orderCut">;

/** Do tej chwili wpis bez `ordered` liczy się jako zamówiony; `undefined` = takich zamówień nie było. */
export function orderCutoff({ orderedAt, orderCut }: OrderedCard): number | undefined {
  return orderCut && orderCut.at === orderedAt ? orderCut.cut : orderedAt;
}

/** Wpis i ta część jego materiału, której nie objęło żadne zamówienie. */
interface UnorderedMaterial { entry: JournalEntry; fittings: Fitting[]; pipes: Pipe[] }

/** Materiał wpisu ponad to, co zamówiono; mniejsza ilość niż zamówiona nic nie odejmuje od innych wpisów. */
function overOrdered({ fittings = [], pipes = [], orderedMat }: JournalEntry): Omit<UnorderedMaterial, "entry"> {
  if (!orderedMat) return { fittings: [], pipes: [] };
  const qty = new Map(orderedMat.fittings.map((f) => [fittingKey(f.name), f.qty]));
  const cm = new Map(orderedMat.pipes.map((p) => [fittingKey(p.name), p.cm]));
  return {
    fittings: fittings.map((f) => ({ ...f, qty: f.qty - (qty.get(fittingKey(f.name)) ?? 0) })).filter((f) => f.qty > 0),
    pipes: pipes.map((p) => ({ ...p, cm: p.cm - (cm.get(fittingKey(p.name)) ?? 0) })).filter((p) => p.cm > 0),
  };
}

/** Wpisy budowy z materiałem, którego nie objęło żadne zamówienie. */
export function materialToOrder(journal: readonly JournalEntry[], siteId: string, card: OrderedCard = {}): UnorderedMaterial[] {
  const after = orderCutoff(card) ?? -Infinity;
  return journal.flatMap((entry) => {
    if (!hasMaterial(entry) || entrySiteId(entry) !== siteId) return [];
    if (entry.ordered === undefined) return (entry.added ?? entry.at) > after ? [{ entry, fittings: entry.fittings ?? [], pipes: entry.pipes ?? [] }] : [];
    const left = overOrdered(entry);
    return left.fittings.length || left.pipes.length ? [{ entry, ...left }] : [];
  });
}

export function siteOrder(journal: readonly JournalEntry[], siteId: string, card: OrderedCard = {}): SiteOrder {
  const picked = materialToOrder(journal, siteId, card);
  return {
    items: sumFittings(picked.map((e) => e.fittings)),
    pipes: sumPipes(picked.map((e) => e.pipes)),
    entries: picked.length,
    since: card.orderedAt ?? null,
  };
}

/**
 * Tekst zamówienia do wysłania (SMS, WhatsApp, mail): nazwa budowy, pozycje i od kiedy liczymy.
 * Bez znaczników formatowania — działa w każdym komunikatorze. W obcym języku bez „Liczone od…”: to informacja dla Ciebie, nie dla hurtowni.
 */
export function orderText(siteName: string, order: SiteOrder, trade: TradeId = BASE_TRADE, w: DocWords = PL_WORDS): string {
  const pl = w.lang === "pl";
  const head = `${w.t("Zamówienie")}${pl ? ` ${tradePack(trade).material.pieces.gen}` : ""} — ${siteName}`;
  if (order.items.length === 0 && order.pipes.length === 0) return `${head}\n${w.t("Nic do zamówienia od ostatniego zamówienia.")}`;
  const lines = [...pieceLines(order, w), ...pipeLines(order, w)];
  if (!pl) return [head, ...lines].join("\n");
  const since = order.since === null
    ? "Liczone od początku budowy."
    : `Liczone od ${dateLocal(new Date(order.since))} (${order.entries} ${pluralPl(order.entries, ["wpis", "wpisy", "wpisów"])}).`;
  return [head, ...lines, since].join("\n");
}

/** „- Rura PEX 16×2: 24,5 m” — rury w wiadomości do hurtowni. */
const pipeLines = (order: SiteOrder, w: DocWords) => order.pipes.map((p) => `- ${w.material(p.name)}: ${w.metres(p.cm)}`);
const pieceLines = (order: SiteOrder, w: DocWords) => order.items.map((f) => `- ${w.material(f.name)}: ${f.qty} ${w.unit("szt.")}`);
const missingLines = (list: readonly Shortage[], w: DocWords) => list.map((s) => `- ${w.material(s.text)}${s.qty ? `: ${w.amount(s.qty)}` : ""}`);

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
export function supplierOrderText(siteName: string, order: SiteOrder, shortages: readonly Shortage[], trade: TradeId = BASE_TRADE, w: DocWords = PL_WORDS): string {
  const { pieces, lengths, counted } = tradePack(trade).material;
  const missing = shortages.filter((s) => s.status === "missing");
  if (missing.length === 0) return orderText(siteName, order, trade, w);
  const lines = [`${w.t("Zamówienie")} — ${siteName}`, `${w.t("Braki")}:`, ...missingLines(missing, w)];
  if (order.pipes.length > 0) lines.push(`${w.title(lengths.title)}:`, ...pipeLines(order, w));
  if (order.items.length > 0) {
    lines.push(`${w.title(pieces.title)}:`, ...pieceLines(order, w));
    if (w.lang === "pl") lines.push(order.since === null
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
  sites: readonly { id: string; name: string; archived?: number; orderedAt?: number; orderCut?: SiteCard["orderCut"]; shortages?: readonly Shortage[] }[],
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
    const order = siteOrder(bySite.get(s.id) ?? [], s.id, s);
    const missing = (s.shortages ?? []).filter((x) => x.status === "missing");
    return order.items.length || order.pipes.length || missing.length ? [{ siteId: s.id, siteName: s.name, order, missing }] : [];
  });
}

/** Pozycja „Do auta” (H1.3): poniżej minimum w aucie. */
export interface VanBuy { name: string; qty: number; unit: string }

/** Jedna wiadomość do hurtowni z grupami „Na budowę: …” i „Do auta”. */
export function wholesaleText(groups: readonly WholesaleGroup[], van: readonly VanBuy[] = [], w: DocWords = PL_WORDS): string {
  const lines = [w.t("Zamówienie do hurtowni")];
  for (const g of groups) {
    lines.push("", `${w.t("Na budowę")}: ${g.siteName}`);
    lines.push(...missingLines(g.missing, w), ...pipeLines(g.order, w), ...pieceLines(g.order, w));
  }
  if (van.length > 0) {
    lines.push("", `${w.t("Do auta")}:`);
    lines.push(...van.map((v) => `- ${w.material(v.name)}: ${w.num(v.qty)} ${w.unit(v.unit)}`));
  }
  return lines.join("\n");
}

/** Numer hurtowni wspólny dla wszystkich budów z listy; różne numery albo żaden = `undefined` (WhatsApp zapyta). */
export function sharedSupplierPhone(phones: readonly (string | undefined)[]): string | undefined {
  const set = new Set(phones.map((p) => (p ? normalizePhone(p) : null)).filter((p): p is string => !!p));
  return set.size === 1 ? [...set][0] : undefined;
}

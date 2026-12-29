import { clientSiteName } from "./clientSiteName";
import { formatZlAuto } from "@/lib/format/money";
import { cell } from "@/lib/shifts/timesheet";
import { extraOf } from "@/lib/extraFields";
import { dateDmy, dayKeyDmy } from "@/lib/dateFormat";

/**
 * Sposób rozliczenia budowy (H3.1, plan 2026-10-29): godziny (stawka w karcie, `SiteCard.rate`),
 * od punktu (stawka domyślna i stawki na typ punktu — decyzja H-4) i ryczałt (kwota za całość
 * i/lub za etapy). Sposoby można łączyć. Czyste dane; zapis w Yjs w `yBilling.ts`, akcje
 * w `billingStore.ts`. Pieniądze są w osobnej mapie, nie w karcie budowy (zasada 4 planu).
 */

export const BILLING_MODES = ["hours", "points", "lump"] as const;
export type BillingMode = (typeof BILLING_MODES)[number];
export const MODE_LABEL: Readonly<Record<BillingMode, string>> = { hours: "Godziny", points: "Od punktu", lump: "Ryczałt" };

/** Budowa bez zapisanego sposobu: same godziny, jak przed H3.1. */
export const DEFAULT_MODES: readonly BillingMode[] = ["hours"];

/** Najwyższa kwota (zł) — ponad to to raczej literówka. */
const AMOUNT_MAX = 10_000_000;

export interface SiteBilling {
  modes: BillingMode[];
  /** Stawka za punkt, gdy typ nie ma własnej (zł). */
  pointRate?: number;
  /** Stawki na typ punktu (`points.ts` → `POINT_TYPES[].id`). */
  typeRates: Record<string, number>;
  /** Ryczałt za całą budowę (zł). */
  lump?: number;
  /** Ryczałt za etap: id etapu (`stages.ts`) → kwota. */
  stageAmounts: Record<string, number>;
  /** Zaliczki i wypłaty (H3.2), od najstarszej. */
  payments: Payment[];
}

/**
 * Złote → grosze jako liczba całkowita. `toPrecision(15)` zdejmuje błąd zapisu binarnego
 * (1,005 × 100 = 100,49999… → 100,5 → 101), zanim zaokrąglenie go utrwali (B1 audytu 2).
 */
export const toGr = (zl: number) => Math.round(Number((zl * 100).toPrecision(15)));
const fromGr = (gr: number) => gr / 100;

/**
 * Kwota z dokumentu; `undefined` = brak albo śmieć. Zaokrąglona do groszy.
 * `allowZero` — stawka rodzaju pracy może być 0 („bezpłatnie”, B5 audytu 2); kwoty i wpłaty nie.
 */
export function cleanAmount(v: unknown, allowZero = false): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && (v > 0 || (allowZero && v === 0)) && v <= AMOUNT_MAX ? fromGr(toGr(v)) : undefined;
}

/** Sposoby w stałej kolejności, bez powtórzeń i nieznanych; `undefined` = nie zapisano. */
export function cleanModes(raw: unknown): BillingMode[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return BILLING_MODES.filter((m) => raw.includes(m));
}

/**
 * Kwota wpisana w polu: „1 250,50” → 1250.5; pusty tekst → `null` (usuń); zły tekst → `undefined`.
 * Spacje (`\s` obejmuje też twarde z formatowania) i „zł” są pomijane.
 */
export function parseAmount(raw: string, allowZero = false): number | null | undefined {
  const t = raw.replace(/\s/g, "").replace(/zł$/i, "").replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return undefined;
  return cleanAmount(Number(t), allowZero);
}

/** Stawka za punkt danego typu: własna typu albo domyślna; `undefined` = bez stawki. */
/** Wartość pod kluczem tylko z własnych pól: id etapu albo typu z kopii może brzmieć `constructor` (D6 audytu — inaczej kwota = funkcja, suma NaN). */
const own = (o: Record<string, number>, k: string): number | undefined => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

export const pointRateFor = (b: Pick<SiteBilling, "pointRate" | "typeRates">, typeId: string): number | undefined => own(b.typeRates, typeId) ?? b.pointRate;

/** „1 250,50 zł” / „8 000 zł”. */
export const money = formatZlAuto;

/** Kwota w polu do edycji: „1250,5”. */
export const amountInput = (n: number | undefined) => (n === undefined ? "" : String(n).replace(".", ","));

/** Suma ryczałtów za etapy. */
export const stagesTotal = (b: Pick<SiteBilling, "stageAmounts">) => Object.values(b.stageAmounts).reduce((s, n) => s + n, 0);

/** Jedna linia w nagłówku panelu: „Godziny · Od punktu 150 zł · Ryczałt 8 000 zł”; `rate` = stawka godzinowa karty. */
export function billingSummary(b: SiteBilling, rate?: number): string {
  if (b.modes.length === 0) return "nie wybrano";
  return b.modes.map((m) => {
    if (m === "hours") return rate ? `${MODE_LABEL.hours} ${money(rate)}/h` : MODE_LABEL.hours;
    if (m === "points") return b.pointRate !== undefined ? `${MODE_LABEL.points} ${money(b.pointRate)}` : MODE_LABEL.points;
    const total = (b.lump ?? 0) + stagesTotal(b);
    return total > 0 ? `${MODE_LABEL.lump} ${money(Math.round(total * 100) / 100)}` : MODE_LABEL.lump;
  }).join(" · ");
}

// ── H3.2 Należności: naliczone, otrzymane, zostało do zapłaty ─────────────────────────────────

export const PAYMENT_NOTE_MAX = 80;
export const PAYMENTS_MAX = 100;

/** Zaliczka albo wypłata od szefa/inwestora. */
export interface Payment {
  id: string;
  /** Dzień wpłaty „RRRR-MM-DD”. */
  day: string;
  amount: number;
  note?: string;
  /** Pola z nowszej wersji — przeżywają zapis (Z-17.3). `id` jest z klucza mapy, nie z wartości. */
  extra?: Record<string, unknown>;
}

const PAYMENT_KNOWN = ["id", "day", "amount", "note"] as const;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Wpłata z dokumentu; `null` = śmieć. */
export function cleanPayment(raw: unknown, id: string): Payment | null {
  const p = raw as Partial<Payment> | null;
  if (!p || typeof p !== "object" || typeof p.day !== "string" || !DAY_RE.test(p.day)) return null;
  const amount = cleanAmount(p.amount);
  if (amount === undefined) return null;
  const note = typeof p.note === "string" ? p.note.trim().replace(/\s+/g, " ").slice(0, PAYMENT_NOTE_MAX).trimEnd() : "";
  const extra = extraOf(p, PAYMENT_KNOWN);
  return { id, day: p.day, amount, ...(note ? { note } : {}), ...(extra ? { extra } : {}) };
}

/** Wpłaty od najstarszej (przy tym samym dniu — po id, żeby kolejność była stała na obu telefonach). */
export const sortPayments = (list: Payment[]) => list.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));

export interface BillingLine {
  kind: "hours" | "points" | "lump" | "stage" | "extra" | "vat";
  /** „Godziny”, „Umywalka”, „Ryczałt za budowę”, nazwa etapu. */
  label: string;
  /** „42 h 30 min × 45 zł/h”, „3 × 150 zł”, „odhaczony 20.10.2026”. */
  detail: string;
  amount: number;
  /** Tylko pozycja godzinowa: minuty, z których liczy się kwota (kolumna w CSV). */
  minutes?: number;
}

/** KW1: co wnoszą do rozliczenia faktury z niego wystawione (`billingInvoice.ts`, kwoty w zł). */
export interface BilledInvoices {
  /** Naliczone kwoty już na fakturach (w ich trybie cen), po korektach. */
  base: number;
  /** VAT doliczony ponad naliczoną kwotę — tylko faktury w cenach netto. */
  vat: { number: string; amount: number }[];
  /** Wpłaty zapisane przy fakturach. */
  payments: Payment[];
  last: { number: string; priceMode: "net" | "gross"; dueDate?: string };
}

export interface BillingInput {
  invoiced?: BilledInvoices;
  billing: SiteBilling;
  /** Stawka godzinowa karty (`SiteCard.rate`). */
  rate?: number;
  /** Minuty na budowie do dziś (`sumSiteMinutes`) i dni z kilkoma budowami bez podziału. */
  minutes: number;
  unsplit: number;
  /** Punkty budowy: typ i czy po białym montażu. */
  /** `rate` — stawka zamrożona w punkcie (D-A4); brak = bieżąca z rozliczenia. */
  points: readonly { type: string; done: boolean; rate?: number }[];
  /** Etapy karty (`siteStages`). */
  stages: readonly { id: string; name: string; done?: number }[];
  /** Nazwa typu punktu (`pointType(id).label`) — wstrzykiwana, żeby nie ciągnąć listy typów. */
  typeLabel: (id: string) => string;
  /** P2.1 Roboty dodatkowe (`siteExtraWorks`): liczą się zaakceptowane z kwotą, niezależnie od sposobu rozliczenia. */
  extras?: readonly { label: string; amount?: number; currency?: "EUR"; accepted?: number; via?: "sign" | "sms" }[];
}

export interface BillingStatement {
  lines: BillingLine[];
  accrued: number;
  paid: number;
  /** Naliczone − otrzymane; ujemne = nadpłata. */
  due: number;
  payments: Payment[];
  /** Czego brakuje do pełnego wyliczenia, np. „Brak stawki godzinowej”. */
  warnings: string[];
}

/** Zaokrąglenie kwoty do groszy. */
/** Do grosza, przez `toGr` — `Math.round(1.005 * 100)` dałoby 100, nie 101. */
export const round2 = (n: number) => toGr(n) / 100;

/** „2026-11-13” → „13.11.2026”. */
export const dmyKey = (key: string) => key.split("-").reverse().join(".");
/**
 * Czas w opisie pozycji: „50 min”, „2 h”, „2 h 15 min” (B2 audytu 2). Ułamek godziny („0,83 h”) nie dawał się
 * przeliczyć na kwotę, która liczy się z minut.
 */
export function durationPl(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Kwota za minuty po stawce godzinowej, w groszach: mnożenie przed dzieleniem, jedno zaokrąglenie (B1). */
const hoursGr = (minutes: number, rate: number) => Math.round((minutes * toGr(rate)) / 60);
const sumGr = (amounts: readonly number[]) => amounts.reduce((s, n) => s + toGr(n), 0);
const dmy = dateDmy;

/**
 * Zestawienie należności budowy (H3.2): godziny × stawka, gotowe punkty × stawka typu (lub domyślna),
 * ryczałt za całość (umówiona kwota, liczona od razu — zaliczki odejmują się od niej) i odhaczone
 * etapy × kwota etapu. Liczą się tylko włączone sposoby; wpłaty — zawsze.
 */
export function billingStatement(input: BillingInput): BillingStatement {
  const { billing: b, rate, minutes, unsplit, points, stages, typeLabel } = input;
  const on = (m: BillingMode) => b.modes.includes(m);
  const lines: BillingLine[] = [];
  const warnings: string[] = [];

  if (on("hours")) {
    if (!rate) { if (minutes > 0) warnings.push(`Brak stawki godzinowej — ${durationPl(minutes)} bez kwoty`); }
    else if (minutes > 0) lines.push({ kind: "hours", label: MODE_LABEL.hours, detail: `${durationPl(minutes)} × ${money(rate)}/h`, amount: fromGr(hoursGr(minutes, rate)), minutes });
    if (unsplit > 0) warnings.push(`Dni z kilkoma budowami bez podziału godzin: ${unsplit}`);
  }

  if (on("points")) {
    // D-A4: stawka zamrożona w punkcie wygrywa z bieżącą — ten sam rodzaj po różnych stawkach to osobne wiersze.
    const groups = new Map<string, { type: string; rate: number | undefined; count: number }>();
    for (const p of points) {
      if (!p.done) continue;
      const rate = p.rate ?? pointRateFor(b, p.type);
      const key = `${p.type}|${rate ?? ""}`;
      const g = groups.get(key);
      if (g) g.count++;
      else groups.set(key, { type: p.type, rate, count: 1 });
    }
    let noRate = 0;
    for (const { type, rate: r, count } of groups.values()) {
      if (r === undefined) { noRate += count; continue; }
      lines.push({ kind: "points", label: typeLabel(type), detail: `${count} × ${money(r)}`, amount: fromGr(count * toGr(r)) });
    }
    if (noRate > 0) warnings.push(`Gotowe punkty bez stawki: ${noRate}`);
    const pending = points.length - points.filter((p) => p.done).length;
    if (pending > 0) warnings.push(`Punkty przed montażem (jeszcze nie liczone): ${pending}`);
  }

  if (on("lump")) {
    if (b.lump !== undefined) lines.push({ kind: "lump", label: "Ryczałt za budowę", detail: "umówiona kwota", amount: b.lump });
    for (const s of stages) {
      const amount = own(b.stageAmounts, s.id);
      if (amount !== undefined && s.done !== undefined) lines.push({ kind: "stage", label: s.name, detail: `etap odhaczony ${dmy(s.done)}`, amount });
    }
  }

  // Rozliczenie z szefem jest w złotych: robota wpisana w euro (dawne zlecenie własne) nie może wejść jako złotówki.
  const extras = (input.extras ?? []).filter((x) => !x.currency);
  for (const x of extras) {
    if (x.accepted === undefined || x.amount === undefined) continue;
    lines.push({ kind: "extra", label: `Roboty dodatkowe: ${x.label}`, detail: `zaakceptowane ${dmy(x.accepted)}${x.via === "sms" ? " (SMS)" : " (podpis)"}`, amount: x.amount });
  }
  const waiting = extras.filter((x) => x.accepted === undefined).length;
  if (waiting > 0) warnings.push(`Roboty dodatkowe czekają na akceptację klienta: ${waiting}`);
  const noAmount = extras.filter((x) => x.accepted !== undefined && x.amount === undefined).length;
  if (noAmount > 0) warnings.push(`Zaakceptowane roboty dodatkowe „wg stawki” bez kwoty: ${noAmount}`);

  for (const v of input.invoiced?.vat ?? []) lines.push({ kind: "vat", label: "VAT", detail: `faktura ${v.number}`, amount: v.amount });

  const payments = sortPayments([...b.payments, ...(input.invoiced?.payments ?? [])]);
  // Po pozycji, potem suma — w groszach, żeby suma zgadzała się z pozycjami, które odbiorca widzi w zestawieniu.
  const accruedGr = sumGr(lines.map((l) => l.amount));
  const paidGr = sumGr(payments.map((p) => p.amount));
  return { lines, accrued: fromGr(accruedGr), paid: fromGr(paidGr), due: fromGr(accruedGr - paidGr), payments, warnings };
}

const dayDmy = dayKeyDmy;

/** Tekst do WhatsAppa: nagłówek, pozycje, wpłaty i „Zostało do zapłaty”. */
export function billingText(siteName: string, st: BillingStatement, today: string): string {
  const out = [`*Rozliczenie — ${clientSiteName(siteName)}*`, `stan na ${dayDmy(today)}`, ""];
  if (st.lines.length === 0) out.push("Nic jeszcze nie naliczone.");
  for (const l of st.lines) out.push(`• ${l.label}: ${l.detail} = ${money(l.amount)}`);
  out.push(`Naliczone razem: *${money(st.accrued)}*`);
  if (st.payments.length > 0) {
    out.push("", "Otrzymane:");
    for (const p of st.payments) out.push(`• ${dayDmy(p.day)}: ${money(p.amount)}${p.note ? ` (${p.note})` : ""}`);
    out.push(`Otrzymane razem: ${money(st.paid)}`);
  }
  out.push("", st.due >= 0 ? `*Zostało do zapłaty: ${money(st.due)}*` : `*Nadpłata: ${money(-st.due)}*`);
  return out.join("\n");
}

const csvNum = (n: number) => String(n).replace(".", ",");

/** CSV (separator `;`, BOM, przecinek dziesiętny — jak `siteMonthCsv`): pozycje (godziny także w minutach), wpłaty, suma. */
export function billingCsv(st: BillingStatement): string {
  const rows: string[][] = [["Rodzaj", "Pozycja", "Szczegóły", "Minuty", "Kwota (zł)"]];
  for (const l of st.lines) rows.push(["Naliczone", l.label, l.detail, l.minutes === undefined ? "" : String(l.minutes), csvNum(l.amount)]);
  for (const p of st.payments) rows.push(["Otrzymane", p.day, p.note ?? "", "", csvNum(p.amount)]);
  rows.push([]);
  rows.push(["Razem", "Naliczone", "", "", csvNum(st.accrued)]);
  rows.push(["Razem", "Otrzymane", "", "", csvNum(st.paid)]);
  rows.push(["Razem", st.due >= 0 ? "Zostało do zapłaty" : "Nadpłata", "", "", csvNum(Math.abs(st.due))]);
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

// ── H3.3 Miesiąc razem: zarobek z budów poza godzinami ─────────────────────────────────────────

interface MonthSiteEarnings {
  /** Punkty po białym montażu w miesiącu, ze stawką. */
  points: { count: number; amount: number };
  /** Gotowe w miesiącu punkty bez żadnej stawki (nie liczone). */
  pointsNoRate: number;
  /** Etapy odhaczone w miesiącu, z kwotą etapu. */
  stages: { count: number; amount: number };
  /** Ryczałt za całość, gdy budowa skończyła się w tym miesiącu (ostatni etap odhaczony, a bez odhaczenia wszystkich — archiwizacja); inaczej 0. */
  lump: number;
  /** B3/D-A3: ryczałt budowy, która jeszcze trwa — pokazywany jako „nierozliczony”, poza sumą. */
  lumpPending: number;
  /** Roboty dodatkowe z kwotą, zaakceptowane w miesiącu (audyt P14) — niezależnie od sposobu rozliczenia, jak w karcie. */
  extras: { count: number; amount: number };
  total: number;
}

/**
 * Zarobek budowy w miesiącu `[from, to)` (ms) bez godzin — godziny liczy Grafik, więc tu ich nie ma
 * (H3.3: nic dwa razy). Punkt liczy się w miesiącu białego montażu, etap — w miesiącu odhaczenia,
 * ryczałt za całość — w miesiącu odhaczenia ostatniego etapu, a gdy etapów nie ma albo nie wszystkie są odhaczone, w miesiącu zakończenia budowy
 * (archiwizacji, decyzja D-A3; do tej pory `lumpPending`). Tylko włączone sposoby.
 */
export function monthSiteEarnings(
  input: { billing: SiteBilling; points: readonly { type: string; doneAt?: number; rate?: number }[]; stages: readonly { id: string; done?: number }[]; archived?: number; extras?: readonly { accepted?: number; amount?: number; currency?: "EUR" }[] },
  from: number, to: number,
): MonthSiteEarnings {
  const { billing: b, points, stages } = input;
  const inMonth = (t: number | undefined) => t !== undefined && t >= from && t < to;
  const out: MonthSiteEarnings = { points: { count: 0, amount: 0 }, pointsNoRate: 0, stages: { count: 0, amount: 0 }, lump: 0, lumpPending: 0, extras: { count: 0, amount: 0 }, total: 0 };
  if (b.modes.includes("points")) {
    for (const p of points) {
      if (!inMonth(p.doneAt)) continue;
      const r = p.rate ?? pointRateFor(b, p.type);
      if (r === undefined) { out.pointsNoRate++; continue; }
      out.points.count++;
      out.points.amount = fromGr(toGr(out.points.amount) + toGr(r));
    }
  }
  if (b.modes.includes("lump")) {
    for (const s of stages) {
      const amount = own(b.stageAmounts, s.id);
      if (amount !== undefined && inMonth(s.done)) { out.stages.count++; out.stages.amount = fromGr(toGr(out.stages.amount) + toGr(amount)); }
    }
    const finished = stages.length > 0 && stages.every((s) => s.done !== undefined);
    if (b.lump !== undefined && finished && inMonth(Math.max(...stages.map((s) => s.done!)))) out.lump = b.lump;
    // Bez etapów albo z nieodhaczonymi (karta bez własnej listy ma domyślne): liczy się miesiąc archiwizacji.
    if (b.lump !== undefined && !finished) {
      if (input.archived === undefined) out.lumpPending = b.lump;
      else if (inMonth(input.archived)) out.lump = b.lump;
    }
  }
  for (const w of input.extras ?? []) {
    if (w.amount === undefined || w.currency || !inMonth(w.accepted)) continue;
    out.extras.count++;
    out.extras.amount = fromGr(toGr(out.extras.amount) + toGr(w.amount));
  }
  out.total = fromGr(sumGr([out.points.amount, out.stages.amount, out.lump, out.extras.amount]));
  return out;
}

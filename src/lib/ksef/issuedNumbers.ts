import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";

/**
 * Najwyższe numery wydane na tym urządzeniu (krok 2.7). Numer liczy się z dokumentów, które są w aplikacji, więc
 * po usunięciu wyceny albo po starszej kopii mógłby wyjść drugi raz. Klucz: numer bez końcówki (`FV/A/2026`, `W/A/2026`).
 * Poza kopią zapasową: starsza kopia cofnęłaby licznik.
 */
type InvoiceKind = "FV" | "FK";
interface Issued {
  last: Record<string, number>;
  /** Po przywróceniu kopii: rodzaje faktur, dla których trzeba zapytać o ostatni numer, jeśli telefon go nie zna. */
  ask?: InvoiceKind[];
}

const PREFIX_RE = /^(FV|FK|W)\/[A-Z0-9]{1,6}\/\d{4}$/;
const LAST_MAX = 999_999;

function cleanIssued(raw: unknown): Issued {
  const r = (raw && typeof raw === "object" ? raw : {}) as { last?: unknown; ask?: unknown };
  const last: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.last && typeof r.last === "object" ? r.last : {})) {
    if (PREFIX_RE.test(k) && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= LAST_MAX) last[k] = v as number;
  }
  const ask = Array.isArray(r.ask) ? (["FV", "FK"] as const).filter((k) => (r.ask as unknown[]).includes(k)) : [];
  return { last, ...(ask.length > 0 ? { ask } : {}) };
}

const store = createPersistedStore<Issued>(PRACA.issuedNumbers, { last: {} }, { merge: (_def, stored) => cleanIssued(stored) });

/** Wydane numery w zwykłej postaci — do dołożenia do listy, z której liczy się następny. */
export const issuedNumbers = (): string[] => Object.entries(store.get().last).map(([k, n]) => `${k}/${String(n).padStart(3, "0")}`);

/** Zapamiętuje numer, jeśli jest wyższy od znanego; obcy zapis pomija. */
export function noteNumber(number: string): void {
  const cut = number.lastIndexOf("/");
  const prefix = number.slice(0, cut);
  const n = Number(number.slice(cut + 1));
  const s = store.get();
  if (!PREFIX_RE.test(prefix) || !Number.isInteger(n) || n < 0 || n > LAST_MAX || (s.last[prefix] ?? -1) >= n) return;
  store.set({ ...s, last: { ...s.last, [prefix]: n } });
}

/** Wołane po przywróceniu kopii: w kopii może nie być najnowszych faktur. */
export const askAfterRestore = (): void => store.set({ ...store.get(), ask: ["FV", "FK"] });

/** Czy przed wystawieniem trzeba zapytać o ostatni numer: przywrócono kopię, a ten telefon nic w tej serii nie wystawił. */
export function useLastUnknown(kind: InvoiceKind, series: string): boolean {
  const s = store.use();
  return (s.ask?.includes(kind) ?? false) && !Object.keys(s.last).some((k) => k.startsWith(`${kind}/${series}/`));
}

/** Odpowiedź użytkownika: ostatni wystawiony numer (0 = żadnego w tym roku). */
export function answerLastNumber(kind: InvoiceKind, series: string, year: number, last: number): void {
  noteNumber(`${kind}/${series}/${year}/${last}`);
  const s = store.get();
  const { ask, ...rest } = s;
  const left = ask?.filter((k) => k !== kind) ?? [];
  store.set({ ...rest, ...(left.length > 0 ? { ask: left } : {}) });
}

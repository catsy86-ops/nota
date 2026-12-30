import * as Y from "yjs";
import { cleanJobMeta, cleanQuoteItem, doneTime, jobSig, QUOTE_ITEMS_MAX, type Job, type JobMeta, type QuoteItem } from "./jobs";
import { cleanAmount } from "./billing";
import { toStored } from "@/lib/extraFields";
import { CONTENT_FIELDS, cleanQuoteDoc, QUOTE_DOC_FIELDS, type QuoteDoc } from "./quoteDoc";

/**
 * Zlecenia własne (H3.4) w Y.Doc notatek — synchronizacja i kopia jak reszta danych. Mapa `studyJobs`:
 * `j␁budowa` wpis zlecenia (status, zakres, termin, marża), `i␁budowa␁id` pozycja wyceny, `c␁budowa` znacznik zmiany
 * treści wyceny (osobny klucz, żeby zmiana pozycji nie przepisywała statusu zmienionego na drugim telefonie),
 * `q␁budowa␁pole` pole dokumentu wyceny (numer, daty, VAT, rabat, uwagi, stan — `quoteDoc.ts`; osobne klucze, bo starsza wersja
 * przepisuje wpis `j` i zgubiłaby nieznane pola, a edycje różnych pól na dwóch telefonach mają się scalać, nie nadpisywać). Dwa telefony
 * dopisujące różne pozycje scalają się bez strat. `f␁budowa␁pole` to status, zakres, termin, marża i wpłata osobno (P6):
 * wpis `j` zapisuje się w całości i zmiana jednego pola cofała inne, zmienione na drugim telefonie. `j` nadal ma wszystkie
 * pola dla starszej wersji, a jego odcisk `sig` mówi, czy to ona zapisała go ostatnia (wtedy ważny jest `j`). `x␁budowa` to inne koszty
 * (liczba, tylko do „Zysku”): poza wpisem `j`, żeby jego odcisk się nie zmienił. Osobno od karty budowy (pieniądze — zasada 4 planu)
 * i od `yStudy.ts` (paczka startowa).
 */

const JOBS_ORIGIN = "jobs";
const SEP = "\u0001";
const key = (...parts: string[]) => parts.join(SEP);
const isId = (v: string) => v.length > 0 && v.length <= 64;

const META_FIELDS = ["state", "scope", "term", "margin", "paidAmount"] as const;
type MetaField = (typeof META_FIELDS)[number];
/** Wartość klucza `f`; status idzie razem ze swoimi datami, `null` = pole puste. */
const fieldValue = (m: JobMeta, f: MetaField): unknown => (f === "state" ? [m.status, m.statusAt, m.doneAt ?? null] : m[f] ?? null);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface JobsDump {
  jobs: Record<string, Job>;
}

export function createYJobs(doc: Y.Doc) {
  const map = doc.getMap<unknown>("studyJobs");
  let snapshot: Map<string, Job> | null = null;
  const listeners = new Set<() => void>();
  map.observe(() => {
    snapshot = null;
    listeners.forEach((l) => l());
  });

  /** Wszystkie zlecenia: id budowy → zlecenie z pozycjami. Ten sam obiekt do następnej zmiany. */
  function all(): Map<string, Job> {
    if (snapshot) return snapshot;
    const metas = new Map<string, JobMeta>();
    const items = new Map<string, QuoteItem[]>();
    const changed = new Map<string, number>();
    const rawDocs = new Map<string, Record<string, unknown>>();
    const costs = new Map<string, number>();
    for (const [k, v] of map.entries()) {
      const [kind, site, id] = k.split(SEP);
      if (!site || !isId(site)) continue;
      if (kind === "j") { const m = readMeta(site, v); if (m) metas.set(site, m); continue; }
      if (kind === "q") { if (id) rawDocs.set(site, { ...rawDocs.get(site), [id]: v }); continue; }
      if (kind === "x") { const c = cleanAmount(v); if (c !== undefined) costs.set(site, c); continue; }
      if (kind === "c") { if (typeof v === "number" && Number.isFinite(v) && v > 0) changed.set(site, v); continue; }
      if (kind === "i" && id && isId(id)) {
        const it = cleanQuoteItem(v, id);
        if (it) { const list = items.get(site) ?? []; list.push(it); items.set(site, list); }
      }
    }
    const out = new Map<string, Job>();
    // Pozycje bez wpisu zlecenia (usunięte na innym telefonie) nie robią z budowy fuchy.
    for (const [site, meta] of metas) {
      const list = (items.get(site) ?? []).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
      const changedAt = Math.max(meta.changedAt ?? 0, changed.get(site) ?? 0);
      const doc = cleanQuoteDoc(rawDocs.get(site)) ?? undefined;
      const otherCosts = costs.get(site);
      out.set(site, { ...meta, ...(changedAt > 0 ? { changedAt } : {}), items: list, ...(doc ? { doc } : {}), ...(otherCosts !== undefined ? { otherCosts } : {}) });
    }
    snapshot = out;
    return out;
  }

  /** Wpis zlecenia z polami z własnych kluczy, chyba że ostatnia zapisała go starsza wersja. */
  function readMeta(site: string, raw: unknown): JobMeta | null {
    const meta = cleanJobMeta(raw);
    if (!meta || (raw as { sig?: unknown }).sig !== jobSig(meta)) return meta;
    const out: Record<string, unknown> = { ...meta };
    for (const f of META_FIELDS) {
      const k = key("f", site, f);
      if (!map.has(k)) continue;
      const v = map.get(k);
      if (f !== "state") out[f] = v ?? undefined;
      else if (Array.isArray(v)) [out.status, out.statusAt, out.doneAt] = v as unknown[];
    }
    return cleanJobMeta(out) ?? meta;
  }

  /** Zapis wpisu i kluczy tych pól, które się zmieniły; pole bez zmian nie rusza zmiany z drugiego telefonu. W transakcji. */
  function writeMeta(site: string, meta: JobMeta, prev?: JobMeta): void {
    map.set(key("j", site), { ...toStored(meta), sig: jobSig(meta) });
    for (const f of META_FIELDS) {
      const k = key("f", site, f);
      const want = fieldValue(meta, f);
      const have = map.has(k) ? map.get(k) : prev ? fieldValue(prev, f) : want;
      if (!same(want, have)) map.set(k, want);
    }
  }

  const get = (site: string): Job | undefined => all().get(site);

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  /** Zakłada albo zmienia wpis zlecenia; `patch` scalany z obecnym. `false` = złe dane. */
  function setMeta(site: string, patch: Partial<JobMeta>, now = Date.now()): boolean {
    if (!isId(site)) return false;
    const prev = get(site);
    const base: Partial<JobMeta> = prev
      ? { status: prev.status, statusAt: prev.statusAt, doneAt: prev.doneAt, scope: prev.scope, term: prev.term, margin: prev.margin, created: prev.created, changedAt: prev.changedAt, paidAmount: prev.paidAmount, v: prev.v, extra: prev.extra }
      : { status: "quote", statusAt: now, created: now };
    const next = { ...base, ...patch };
    if (patch.status && patch.status !== prev?.status && patch.statusAt === undefined) next.statusAt = now;
    // Chwila wykonania (audyt P3, P7): raz ustawiona przeżywa „Zapłacone”; cofnięcie do wyceny albo umówienia ją zdejmuje.
    if (patch.status && patch.status !== prev?.status && !("doneAt" in patch)) {
      next.doneAt = patch.status === "done" || patch.status === "paid" ? (prev ? doneTime(prev) : undefined) ?? now : undefined;
    }
    // Zmiana treści dla klienta unieważnia wcześniejszy podpis na potwierdzeniu (H3.5).
    const contentChanged = prev !== undefined && (("scope" in patch && patch.scope !== prev.scope) || ("margin" in patch && patch.margin !== prev.margin)) && !("changedAt" in patch);
    if (contentChanged) next.changedAt = now;
    const clean = cleanJobMeta(next);
    if (!clean) return false;
    const marginChanged = prev !== undefined && clean.margin !== prev.margin;
    doc.transact(() => {
      // Znacznik zmiany też osobno: wpis `j` z drugiego telefonu mógłby go cofnąć i podpis byłby znów ważny.
      const stamp = map.get(key("c", site));
      if (contentChanged) map.set(key("c", site), now);
      // „Cofnij” oddaje poprzedni znacznik, o ile od tamtej pory nikt go nie ruszył.
      else if ("changedAt" in patch && stamp !== undefined && stamp === (map.get(key("j", site)) as Partial<JobMeta> | undefined)?.changedAt) {
        if (clean.changedAt === undefined) map.delete(key("c", site));
        else map.set(key("c", site), clean.changedAt);
      }
      writeMeta(site, clean, prev);
      if (!prev || marginChanged) map.set(key("q", site, "unitPrices"), true);
      // Starsza wersja zdejmuje zlecenie bez tego klucza; nowe zlecenie nie może przejąć dawnych kosztów.
      if (!prev) map.delete(key("x", site));
    }, JOBS_ORIGIN);
    return true;
  }

  /** Inne koszty zlecenia; `undefined` je zdejmuje. To nie treść dla klienta, więc podpis zostaje ważny. `false` = zła kwota. */
  function setOtherCosts(site: string, amount: number | undefined): boolean {
    const clean = cleanAmount(amount);
    if (!get(site) || (amount !== undefined && clean === undefined)) return false;
    doc.transact(() => { if (clean === undefined) map.delete(key("x", site)); else map.set(key("x", site), clean); }, JOBS_ORIGIN);
    return true;
  }

  /** Nowa albo zmieniona pozycja wyceny; `false` = zła pozycja albo za dużo pozycji. */
  function saveItem(site: string, item: QuoteItem): boolean {
    if (!isId(site) || !isId(item.id) || !get(site)) return false;
    const clean = cleanQuoteItem(item, item.id);
    const exists = map.has(key("i", site, item.id));
    if (!clean || (!exists && (get(site)?.items.length ?? 0) >= QUOTE_ITEMS_MAX)) return false;
    const { id, ...value } = toStored(clean);
    doc.transact(() => {
      map.set(key("i", site, id), value);
      touch(site);
    }, JOBS_ORIGIN);
    return true;
  }

  /**
   * Zmiana dokumentu wyceny (numer, daty, VAT, rabat, uwagi, stan): `patch` scalany z obecnym, pole `undefined` je zdejmuje.
   * Zmiana treści widocznej dla klienta (`CONTENT_FIELDS`) unieważnia wcześniejszy podpis, jak zmiana pozycji.
   * `false` = brak zlecenia albo dokument po zmianie jest nieprawidłowy.
   */
  function setDoc(site: string, patch: Partial<QuoteDoc>, now = Date.now()): boolean {
    const prev = get(site);
    if (!prev) return false;
    const next: Record<string, unknown> = { ...prev.doc, ...patch };
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k];
    const clean = cleanQuoteDoc(next);
    // Walidacja przed jakimkolwiek zapisem: pole z patcha, które czyszczenie odrzuciło (np. rabat 150), unieważnia całą zmianę —
    // błędna zmiana nie może skasować poprzedniej, poprawnej wartości.
    for (const [k, v] of Object.entries(patch)) if (v !== undefined && clean?.[k as keyof QuoteDoc] === undefined) return false;
    // Zapisujemy tylko pola, które się zmieniły: edycje różnych pól na dwóch telefonach scalają się, a nie nadpisują całości.
    const changed = QUOTE_DOC_FIELDS.filter((f) => JSON.stringify(prev.doc?.[f]) !== JSON.stringify(clean?.[f]));
    if (changed.length === 0) return true;
    doc.transact(() => {
      for (const f of changed) {
        const v = clean?.[f];
        if (v === undefined) map.delete(key("q", site, f));
        else map.set(key("q", site, f), v);
      }
      if (changed.some((f) => CONTENT_FIELDS.includes(f))) touch(site, now);
    }, JOBS_ORIGIN);
    return true;
  }

  /** Znacznik zmiany treści wyceny (H3.5) — w tej samej transakcji co zmiana pozycji. */
  function touch(site: string, now = Date.now()): void {
    if (!get(site)) return;
    // Osobny klucz: wcześniej `touch` przepisywał cały wpis zlecenia ze stanu tego telefonu i mógł cofnąć status
    // zmieniony w tym czasie na drugim (W16).
    map.set(key("c", site), now);
    // Zmieniona wycena i tak traci podpis, więc od tej chwili liczy się jak faktura (`QuoteDoc.unitPrices`).
    map.set(key("q", site, "unitPrices"), true);
  }

  /**
   * Zmiana wyceny z „Cofnij”. Cofnięcie oddaje też znacznik zmiany i sposób liczenia sprzed niej, więc podpis klienta pod
   * tą samą treścią znów jest ważny — o ile od tamtej pory nikt (także drugi telefon) wyceny nie ruszył.
   */
  function undoable<T>(site: string, change: () => T): { result: T; undo: (revert: () => void) => void } {
    const keys = [key("c", site), key("q", site, "unitPrices")];
    const read = () => keys.map((k) => map.get(k));
    const before = read();
    const result = change();
    const after = read();
    return {
      result,
      undo(revert) {
        const untouched = read().every((v, i) => v === after[i]);
        doc.transact(() => {
          revert();
          if (!untouched || !map.has(key("j", site))) return;
          keys.forEach((k, i) => { if (before[i] === undefined) map.delete(k); else map.set(k, before[i]); });
        }, JOBS_ORIGIN);
      },
    };
  }

  function removeItem(site: string, id: string): QuoteItem | null {
    const k = key("i", site, id);
    const prev = get(site)?.items.find((i) => i.id === id) ?? null;
    if (map.has(k)) doc.transact(() => { map.delete(k); touch(site); }, JOBS_ORIGIN);
    return prev;
  }

  /** Zdejmuje zlecenie z karty (karta zostaje zwykłą budową); zwraca je do „Cofnij”. */
  function remove(site: string): Job | null {
    const prev = get(site) ?? null;
    if (!prev) return null;
    doc.transact(() => {
      map.delete(key("j", site));
      map.delete(key("c", site));
      map.delete(key("x", site));
      for (const k of [...map.keys()]) if (k.startsWith(key("q", site, "")) || k.startsWith(key("f", site, ""))) map.delete(k);
      for (const i of prev.items) map.delete(key("i", site, i.id));
    }, JOBS_ORIGIN);
    return prev;
  }

  function restore(site: string, job: Job): void {
    if (!isId(site)) return;
    const meta = cleanJobMeta(job);
    if (!meta) return;
    doc.transact(() => {
      writeMeta(site, meta);
      const costs = cleanAmount(job.otherCosts);
      if (costs !== undefined) map.set(key("x", site), costs);
      for (const [f, v] of Object.entries(cleanQuoteDoc(job.doc) ?? {})) map.set(key("q", site, f), v);
      for (const i of job.items) {
        const it = isId(i.id) ? cleanQuoteItem(i, i.id) : null;
        if (it) { const { id, ...value } = toStored(it); map.set(key("i", site, id), value); }
      }
    }, JOBS_ORIGIN);
  }

  function dump(): JobsDump {
    // Kształt zapisu: nieznane pola zlecenia i pozycji na wierzchu (Z-17.3).
    return { jobs: Object.fromEntries([...all()].map(([site, job]) => [site, { ...toStored(job), items: job.items.map((i) => toStored(i) as QuoteItem) } as Job])) };
  }

  /**
   * Scala kopię: zlecenia i pozycje, których tu nie ma, dochodzą; istniejące zostają. Dopisana treść unieważnia podpis
   * klienta jak każda zmiana wyceny, a z kopii w innej walucie nie wchodzą żadne kwoty (4000 zł stałoby się 4000 €).
   */
  function mergeDump(raw: unknown): void {
    const jobs = (raw as Partial<JobsDump> | null)?.jobs;
    if (!jobs || typeof jobs !== "object") return;
    doc.transact(() => {
      for (const [site, data] of Object.entries(jobs).slice(0, 500)) {
        if (!isId(site) || !data || typeof data !== "object") continue;
        const meta = cleanJobMeta(data);
        if (!meta) continue;
        const known = map.has(key("j", site));
        if (!known) writeMeta(site, meta);
        const quote = cleanQuoteDoc((data as Partial<Job>).doc) ?? {};
        const otherCurrency = known && map.get(key("q", site, "currency")) !== (quote as Partial<QuoteDoc>).currency;
        const costs = cleanAmount((data as Partial<Job>).otherCosts);
        if (costs !== undefined && !otherCurrency && !map.has(key("x", site))) map.set(key("x", site), costs);
        let changed = false;
        for (const [f, v] of Object.entries(quote)) {
          if (otherCurrency && (f === "deposit" || f === "depositPaid")) continue;
          // Sposób liczenia i waluta zostają przy zleceniu, które tu już jest: kopia nie może ruszyć podpisanej kwoty.
          if (!map.has(key("q", site, f)) && !(known && (f === "unitPrices" || f === "currency"))) {
            map.set(key("q", site, f), v);
            if (CONTENT_FIELDS.includes(f as keyof QuoteDoc)) changed = true;
          }
        }
        const list = otherCurrency ? [] : (data as Partial<Job>).items;
        for (const v of Array.isArray(list) ? list.slice(0, QUOTE_ITEMS_MAX) : []) {
          const id = (v as Partial<QuoteItem> | null)?.id;
          const it = typeof id === "string" && isId(id) ? cleanQuoteItem(v, id) : null;
          if (it && !map.has(key("i", site, it.id))) { const { id: _, ...value } = toStored(it); map.set(key("i", site, it.id), value); changed = true; }
        }
        if (known && changed) map.set(key("c", site), Date.now());
      }
    }, JOBS_ORIGIN);
  }

  return { all, get, subscribe, setMeta, setDoc, setOtherCosts, undoable, saveItem, removeItem, remove, restore, dump, mergeDump };
}

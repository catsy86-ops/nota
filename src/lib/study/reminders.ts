import { TEST_TOPICS } from "./pressureTest";
import { dueServiceCalls, serviceDayKey, warrantyDaysLeft } from "./service";
import { entrySiteId, type SiteCard } from "./sites";
import { ORDER_LATE_DAYS, dueDayValue, orderLateFrom } from "./shortages";
import type { JournalEntry } from "./journalEntry";
import { bookedJobsOn, type Job } from "./jobs";
import { sitePack } from "./trades/registry";

/** Problem otwarty dłużej niż tyle dni dostaje przypomnienie (plan Nauki i Dziennika, 2026-10-15). */
export const REMINDER_PROBLEM_DAYS = 3;
/** Materiał „zamówiony” dłużej niż tyle dni, a wciąż nie „dostarczony” — przypomnienie przy budowie. */
export const REMINDER_ORDER_DAYS = ORDER_LATE_DAYS;
/** Wycena wysłana klientowi dłużej niż tyle dni temu, a bez przyjęcia i odrzucenia — przypomnienie o telefonie (plan wycen 5.1). */
export const REMINDER_QUOTE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Etapy karty budowy (`stages.ts`): instalacja pod posadzką / w ścianie, próba i zakrycie. */
const INSTALL_STAGE_IDS: readonly string[] = ["kan-pod", "woda", "kan-pion"];
const TEST_STAGE_ID = "proba";
const COVER_STAGE_ID = "zakrycie";

export type StudyReminder =
  | { kind: "job-today"; siteId: string; site: string; time: string }
  | { kind: "stale-problems"; count: number; oldest: number }
  | { kind: "no-test"; siteId: string; site: string }
  | { kind: "late-order"; siteId: string; site: string; items: string[] }
  | { kind: "delivery-today"; siteId: string; site: string; items: string[] }
  | { kind: "service-due"; siteId: string; site: string; items: string[] }
  | { kind: "pre-cover-test"; siteId: string; site: string }
  | { kind: "warranty-expiring"; siteId: string; site: string; daysLeft: number }
  | { kind: "quote-silent"; siteId: string; site: string; days: number };

/**
 * Przypomnienia do dziennika:
 * - umówione zlecenie (`jobs`) z terminem na dziś,
 * - są problemy otwarte dłużej niż `REMINDER_PROBLEM_DAYS` dni (od momentu wpisu problemu),
 * - budowa ma montaż (wpis z kształtkami albo z tematu próby szczelności), a żaden jej wpis nie ma
 *   protokołu próby — a zakrycie grozi przed próbą, nie po niej (bez archiwum i bez odhaczonej na
 *   karcie „Próby” albo „Zakrycia”); to i przypomnienie z etapów tylko w branży z próbą szczelności,
 * - braki materiału budowy (`SiteCard.shortages`) „zamówione” ponad `REMINDER_ORDER_DAYS` dni temu
 *   i wciąż niedostarczone — pora zadzwonić do hurtowni (budowy w archiwum pomijamy),
 * - zgłoszenia serwisowe (`service.ts`) z terminem dziś albo zaległym — także na budowie w archiwum,
 * - wyceny zleceń (`jobs`) wysłane klientowi ponad `REMINDER_QUOTE_DAYS` dni temu, wciąż w stanie „Wycena” i bez
 *   przyjęcia ani odrzucenia (znacznik późniejszy niż wysłanie zamyka sprawę; budowy w archiwum pomijamy),
 * - gwarancje (`SiteCard.warranty`) kończące się w ciągu 30 dni, także na budowie w archiwum.
 *
 * Czysta funkcja: przypomnienie znika samo, gdy warunek przestaje być prawdziwy (problem rozwiązany,
 * protokół dopisany). Bez wpisów z budowy — brak przypomnień.
 */
export function studyReminders(
  journal: readonly JournalEntry[],
  now: number = Date.now(),
  siteCards: Readonly<Record<string, Pick<SiteCard, "id" | "name" | "archived" | "shortages" | "service" | "stages" | "warranty" | "trade">>> = {},
  jobs: ReadonlyMap<string, Pick<Job, "status" | "doc" | "term">> = new Map(),
): StudyReminder[] {
  const out: StudyReminder[] = bookedJobsOn(serviceDayKey(now), siteCards, jobs).map(({ siteId, name, time }) => ({ kind: "job-today", siteId, site: name, time }));

  // Budowa w archiwum nie przypomina o swoich problemach: tam nikt już nie wraca.
  const stale = journal.filter((e) => e.kind === "problem" && e.resolved === undefined && now - e.at > REMINDER_PROBLEM_DAYS * DAY_MS
    && siteCards[entrySiteId(e)]?.archived === undefined);
  if (stale.length > 0) {
    out.push({ kind: "stale-problems", count: stale.length, oldest: Math.min(...stale.map((e) => e.at)) });
  }

  // Budowy po id; nazwa z najnowszego wpisu (może być zmieniona po drodze).
  const sites = new Map<string, { site: string; at: number; install: boolean; tested: boolean }>();
  for (const e of journal) {
    const id = entrySiteId(e);
    if (id === "") continue;
    const s = sites.get(id) ?? { site: e.site.trim(), at: e.at, install: false, tested: false };
    if (e.at >= s.at) { s.site = e.site.trim(); s.at = e.at; }
    if ((e.fittings?.length ?? 0) > 0 || (e.topic !== null && TEST_TOPICS.has(e.topic))) s.install = true;
    // Nieszczelna albo jeszcze trwająca próba (`startedAt`) nie zamyka sprawy (B11 audytu 2026-12-23).
    if (e.test?.ok && e.test.startedAt === undefined) s.tested = true;
    sites.set(id, s);
  }
  // Budowa w archiwum albo z odhaczoną na karcie próbą lub zakryciem — protokół już nie grozi.
  const stageDone = (card: (typeof siteCards)[string] | undefined, id: string) =>
    (card?.stages ?? []).some((x) => x.id === id && x.done !== undefined);
  // Próba szczelności tylko w branży, która ją ma: osprzęt elektryka jest w tym samym polu co kształtki, a temat próby
  // mógł zostać w szkicu po innej budowie. Remont z etapem próby na liście przypomina dalej. Budowa bez karty to hydraulik.
  const needsTest = (card: (typeof siteCards)[string] | undefined) =>
    sitePack(card).protocol === "pressure" || (card?.stages ?? []).some((x) => x.id === TEST_STAGE_ID);
  for (const [siteId, s] of sites) {
    if (!s.install || s.tested) continue;
    const card = siteCards[siteId];
    if (!needsTest(card)) continue;
    if (card?.archived !== undefined || stageDone(card, TEST_STAGE_ID) || stageDone(card, COVER_STAGE_ID)) continue;
    out.push({ kind: "no-test", siteId, site: s.site });
  }

  // Próba przed zakryciem z etapów: instalacja odhaczona na karcie, a protokołu nie ma ani w dzienniku,
  // ani jako odhaczony etap „Próba”, i zakrycie jeszcze nie odhaczone. Budowy z „no-test” pomijamy — tam już wisi.
  for (const card of Object.values(siteCards)) {
    if (card.archived !== undefined || !needsTest(card)) continue;
    const done = new Set((card.stages ?? []).filter((x) => x.done !== undefined).map((x) => x.id));
    const installed = INSTALL_STAGE_IDS.some((id) => done.has(id));
    if (!installed || done.has(TEST_STAGE_ID) || done.has(COVER_STAGE_ID)) continue;
    const journal = sites.get(card.id);
    if (journal && (journal.tested || journal.install)) continue;
    out.push({ kind: "pre-cover-test", siteId: card.id, site: card.name });
  }

  for (const card of Object.values(siteCards)) {
    if (card.archived !== undefined) continue;
    const late = (card.shortages ?? []).filter((x) => { const from = orderLateFrom(x); return from !== null && now > from; });
    if (late.length > 0) out.push({ kind: "late-order", siteId: card.id, site: card.name, items: late.map((x) => x.text) });
  }

  // Dostawa dziś (2.2): zamówione z terminem na dzisiejszy dzień — wiersz na Dziś, zanim zrobi się spóźnienie.
  const deliveryDay = serviceDayKey(now);
  for (const card of Object.values(siteCards)) {
    if (card.archived !== undefined) continue;
    const arriving = (card.shortages ?? []).filter((x) => x.status === "ordered" && dueDayValue(x.due) === deliveryDay);
    if (arriving.length > 0) out.push({ kind: "delivery-today", siteId: card.id, site: card.name, items: arriving.map((x) => x.text) });
  }

  const today = serviceDayKey(now);
  for (const card of Object.values(siteCards)) {
    const due = dueServiceCalls(card.service ?? [], today);
    if (due.length > 0) out.push({ kind: "service-due", siteId: card.id, site: card.name, items: due.map((c) => c.text) });
  }

  // Wycena wysłana, a klient milczy (5.1): wiersz w Dziś i Terminach, dopóki nie zostanie przyjęta ani odrzucona.
  for (const [siteId, job] of jobs) {
    const card = siteCards[siteId];
    const sent = job.doc?.sentAt ?? 0;
    const decided = Math.max(job.doc?.acceptedAt ?? 0, job.doc?.rejectedAt ?? 0);
    if (!card || card.archived !== undefined || job.status !== "quote" || sent <= 0 || decided >= sent) continue;
    if (now - sent > REMINDER_QUOTE_DAYS * DAY_MS) out.push({ kind: "quote-silent", siteId, site: card.name, days: Math.floor((now - sent) / DAY_MS) });
  }

  // B3.10: przypomnienie 30 dni przed końcem gwarancji, także w archiwum: kończy się długo po robocie (decyzja z 2026-12-28).
  for (const card of Object.values(siteCards)) {
    if (!card.warranty) continue;
    const daysLeft = warrantyDaysLeft(card.warranty, today);
    if (daysLeft > 0 && daysLeft <= 30) {
      out.push({ kind: "warranty-expiring", siteId: card.id, site: card.name, daysLeft });
    }
  }

  return out;
}

import { localDayKey } from "@/lib/dayDone";
import { KIND_SIGN, personKey, type PersonDebts } from "./model";
import { allocate, planState, type DebtPlan } from "./plans";

const dayMs = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));

/**
 * O ile dni osoba (albo my wobec niej) jest po najstarszym niespłaconym terminie; 0 = nic nie zalega (DL2).
 * Liczy tylko stronę bieżącego salda i tylko pożyczki, których spłaty jeszcze nie pokryły: z planu rat termin najstarszej
 * niezapłaconej raty, a bez planu — termin notatki zwrotu (`reminderOf`). Odłożona notatka przesuwa więc zaległość.
 */
export function daysOverdue(person: PersonDebts, plans: readonly DebtPlan[], reminderOf: (noteId: string) => number | null, today = localDayKey()): number {
  if (person.balance === 0) return 0;
  const sign = person.balance > 0 ? 1 : -1;
  const { covered } = allocate(person.entries, sign);
  let worst = 0;
  for (const e of person.entries) {
    if (KIND_SIGN[e.kind] !== sign || (covered.get(e.id) ?? 0) >= e.amount) continue;
    const plan = plans.find((p) => p.entryId === e.id);
    let due: string | null = null;
    if (plan) due = planState(plan, person.entries, today)?.next?.due ?? null;
    else if (e.dueNoteId) {
      const at = reminderOf(e.dueNoteId);
      due = at === null ? null : localDayKey(new Date(at));
    }
    if (due && due < today) worst = Math.max(worst, Math.round((dayMs(today) - dayMs(due)) / 86_400_000));
  }
  return worst;
}

/** Zaległość każdej osoby (tylko > 0), po kluczu osoby. */
export function overdueByPerson(people: readonly PersonDebts[], plans: readonly DebtPlan[], reminderOf: (noteId: string) => number | null, today = localDayKey()): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of people) {
    const days = daysOverdue(p, plans, reminderOf, today);
    if (days > 0) out.set(personKey(p.name), days);
  }
  return out;
}

/** Zaległe na górze, od najdłużej czekających; reszta w dotychczasowej kolejności (`sort` jest stabilny). */
export function overdueFirst(people: readonly PersonDebts[], overdue: ReadonlyMap<string, number>): PersonDebts[] {
  return [...people].sort((a, b) => (overdue.get(b.key) ?? 0) - (overdue.get(a.key) ?? 0));
}

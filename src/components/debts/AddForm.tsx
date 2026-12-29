import { useHoldAutoUpdate } from "@/hooks/useHoldAutoUpdate";
import { prefersReducedMotion } from "@/lib/motion";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { HandCoins } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useDayClock } from "@/lib/dayClock";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { localDayKey } from "@/lib/dayDone";
import { addDebtFromText, addDebtPlan, addPaidRates, attachPlanNote, removeDebt, updateDebt } from "@/lib/debts/store";
import { amountText } from "@/lib/debts/hideAmounts";
import { DEBT_KIND_LABEL, DEBT_NOTE_LABEL, DEBT_NOTE_MAX, DEBT_PERSON_MAX, formatAmount, knownPeople, parseAmount, type DebtEntry, type DebtKind } from "@/lib/debts/model";
import { cardVariant } from "@/components/ui/card";
import { PLAN_MAX_RATES, PLAN_MIN_RATES, rateAmounts, rateDue, ratesBefore } from "@/lib/debts/plans";
import { KindPicker } from "./KindPicker";
import { type AddReminderNote, dueAt, dueTitle, hasDue } from "./debtTypes";

/** Wcześniejsza data to literówka w roku. */
const OLDEST_FIRST_RATE = "2000-01-01";

/** Dodawanie: osoba, rodzaj, kwota, dzień i notatka. Po zapisie zostaje osoba — kolejne pozycje dopisuje się szybciej. */
export function AddForm({ entries, addReminderNote, hidden, initialPerson, focusAmount, focusPerson }: {
  entries: DebtEntry[];
  addReminderNote?: AddReminderNote;
  hidden: boolean;
  /** 2.1: osoba z „+ Nowy wpis: {imię}”. */
  initialPerson?: string;
  /** Po otwarciu z arkusza osoby: kursor w kwocie; z pustego stanu (4.4): w polu „Kto”. */
  focusAmount?: boolean;
  focusPerson?: boolean;
}) {
  const [person, setPerson] = useState(initialPerson ?? "");
  const [kind, setKind] = useState<DebtKind>("lent");
  const [amount, setAmount] = useState("");
  // 1.7: dzień formularza idzie za zegarem (po północy „dziś” to nowy dzień), dopóki nie wybrano innego.
  useDayClock();
  const today = localDayKey();
  const [pickedAt, setPickedAt] = useState<string | null>(null);
  const [note, setNote] = useState("");
  useHoldAutoUpdate(amount.trim() !== "" || note.trim() !== "" || person.trim() !== (initialPerson ?? ""));
  // Termin zwrotu (dzień, 9:00) — tylko przy pożyczce i długu; zapisuje się jako notatka z przypomnieniem.
  const [due, setDue] = useState("");
  // L2.1: „w ratach” — liczba rat i termin pierwszej (dzień miesiąca z tej daty); zamiast jednego terminu zwrotu.
  const [inRates, setInRates] = useState(false);
  const [rates, setRates] = useState("6");
  // DL1: pierwsza rata w przeszłości = pożyczka już trwa. Dzień wpisu idzie wtedy za pierwszą ratą, a liczbę wpłaconych
  // rat podpowiada kalendarz (wszystkie z minionym terminem), dopóki nie wpisano innej.
  const [paidText, setPaidText] = useState<string | null>(null);
  const running = hasDue(kind) && inRates && !!due && due < today;
  const at = pickedAt ?? (running ? due : today);
  const suggestedPaid = running ? Math.min(Math.max(0, Number(rates) - 1), ratesBefore({ first: due, day: Number(due.slice(8, 10)), count: Math.min(PLAN_MAX_RATES, Number(rates)) }, today)) : 0;
  const paidRates = paidText ?? String(suggestedPaid);
  const [error, setError] = useState<{ field: "person" | "amount" | "due" | "rates" | "paid"; text: string } | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const people = useMemo(() => knownPeople(entries), [entries]);
  const personRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focusAmount && !focusPerson) return;
    const el = focusPerson ? personRef.current : amountRef.current;
    const reduce = prefersReducedMotion();
    el?.scrollIntoView?.({ block: "center", behavior: reduce ? "auto" : "smooth" });
    el?.focus({ preventScroll: true });
  }, [focusAmount, focusPerson]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!person.trim()) { haptic("warn"); setError({ field: "person", text: "Podaj, kto to jest — imię albo nazwę." }); return; }
    if (parseAmount(amount) === null) { haptic("warn"); setError({ field: "amount", text: "Wpisz kwotę większą od zera, np. 150 albo 99,90." }); return; }
    const withDue = hasDue(kind) && !!due;
    const planned = hasDue(kind) && inRates;
    const count = Number(rates);
    if (planned) {
      if (!Number.isInteger(count) || count < PLAN_MIN_RATES || count > PLAN_MAX_RATES) { haptic("warn"); setError({ field: "rates", text: `Liczba rat od ${PLAN_MIN_RATES} do ${PLAN_MAX_RATES}.` }); return; }
      if (rateAmounts(parseAmount(amount)!, count)[0] <= 0) { haptic("warn"); setError({ field: "rates", text: "Rata wyszłaby 0 zł — mniej rat albo większa kwota." }); return; }
      if (!due) { haptic("warn"); setError({ field: "due", text: "Podaj termin pierwszej raty." }); return; }
    }
    if (withDue && !planned && due < today) { haptic("warn"); setError({ field: "due", text: "Termin zwrotu nie może być w przeszłości." }); return; }
    if (planned && due < OLDEST_FIRST_RATE) { haptic("warn"); setError({ field: "due", text: "Sprawdź rok pierwszej raty." }); return; }
    const alreadyPaid = running ? Number(paidRates || "0") : 0;
    if (alreadyPaid >= count && planned) { haptic("warn"); setError({ field: "paid", text: `Najwyżej ${count - 1} — przy wszystkich wpłaconych pożyczka jest już oddana.` }); return; }
    const entry = addDebtFromText(person, kind, amount, note, at || undefined);
    if (!entry) { setError({ field: "person", text: "Nie udało się zapisać — sprawdź nazwę i datę." }); return; }
    const plan = planned ? addDebtPlan({ entryId: entry.id, count, day: Number(due.slice(8, 10)), first: due }) : null;
    const paidEntry = plan && alreadyPaid > 0 ? addPaidRates(plan, alreadyPaid) : null;
    if (withDue && addReminderNote) {
      // Notatka z przypomnieniem trafia do Dziś, Terminów i powiadomień; wpis pamięta jej id.
      const title = dueTitle(kind, entry.person, plan ? rateAmounts(entry.amount, count)[0] : entry.amount, hidden);
      // Trwająca pożyczka: dzwoni najbliższa rata, która nie minęła; zaległe pokazuje lista osób i Dziś.
      const nextRate = plan ? Math.max(alreadyPaid, ratesBefore(plan, today)) + 1 : 1;
      if (!plan || nextRate <= plan.count) {
        const noteId = addReminderNote(plan ? `${title} (rata)` : title, entry.note, dueAt(plan ? rateDue(plan, nextRate) : due), [DEBT_NOTE_LABEL]);
        updateDebt({ ...entry, dueNoteId: noteId });
        if (plan) attachPlanNote(noteId, plan);
      }
    }
    setInRates(false);
    setError(null);
    setAmount("");
    setNote("");
    setDue("");
    setPickedAt(null);
    setPaidText(null);
    haptic("success");
    toast.success(`${DEBT_KIND_LABEL[kind]}: ${entry.person}, ${formatAmount(entry.amount)}`, {
      action: { label: "Cofnij", onClick: () => { if (paidEntry) removeDebt(paidEntry.id); removeDebt(entry.id); } },
    });
    amountRef.current?.focus();
  };

  const err = (f: NonNullable<typeof error>["field"]) => (error?.field === f ? error.text : null);
  const parsedAmount = parseAmount(amount);
  const rateCount = Number(rates);
  let rateHint: string | undefined;
  if (parsedAmount !== null && rateCount >= PLAN_MIN_RATES && rateCount <= PLAN_MAX_RATES) {
    const parts = rateAmounts(parsedAmount, rateCount);
    const last = parts[parts.length - 1];
    rateHint = `Rata: ${amountText(parts[0], hidden)}${last !== parts[0] ? `, ostatnia ${amountText(last, hidden)}` : ""}`;
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Nowy wpis" className={cn(cardVariant(), "@container mb-6 space-y-4 p-card")}>
      <KindPicker value={kind} onChange={setKind} />

      <div className="grid gap-3 @md:grid-cols-2">
        <Field label="Kto" error={err("person")}>
          {(c) => (
            <Input
              {...c}
              ref={personRef}
              list={`${uid}-people`}
              value={person}
              maxLength={DEBT_PERSON_MAX}
              placeholder="Imię albo nazwa"
              autoComplete="off"
              className={cn("shake-invalid", c.className)}
              onChange={(e) => { setPerson(e.target.value); setError(null); }}
            />
          )}
        </Field>
        <Field label="Kwota" unit="zł" error={err("amount")}>
          {(c) => (
            <Input
              {...c}
              ref={amountRef}
              inputMode="decimal"
              value={amount}
              placeholder="0,00"
              className={cn("shake-invalid tabular-nums", c.className)}
              onChange={(e) => { setAmount(e.target.value); setError(null); }}
            />
          )}
        </Field>
        <datalist id={`${uid}-people`}>{people.map((p) => <option key={p} value={p} />)}</datalist>
      </div>

      <div className="grid gap-3 @md:grid-cols-[auto_1fr]">
        <Field label="Dzień">
          {(c) => <Input {...c} type="date" value={at} max={today} onChange={(e) => setPickedAt(e.target.value || null)} />}
        </Field>
        <Field label="Za co" optional>
          {(c) => <Input {...c} value={note} maxLength={DEBT_NOTE_MAX} placeholder="np. zaliczka na materiał" onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>

      {hasDue(kind) && (
        <label className="flex items-center gap-2 text-sm coarse:min-h-11">
          <input type="checkbox" className="size-4" checked={inRates} onChange={(e) => { setInRates(e.target.checked); setError(null); }} />
          W ratach (co miesiąc)
        </label>
      )}
      {hasDue(kind) && inRates && (
        <Field
          label="Liczba rat"
          error={err("rates")}
          hint={rateHint}
        >
          {(c) => (
            <Input
              {...c}
              inputMode="numeric"
              value={rates}
              className={cn("shake-invalid tabular-nums", c.className)}
              onChange={(e) => { setRates(e.target.value.replace(/\D/g, "").slice(0, 2)); setError(null); }}
            />
          )}
        </Field>
      )}
      {hasDue(kind) && (
        <Field
          label={inRates ? "Pierwsza rata" : "Termin zwrotu"}
          optional={!inRates}
          hint={inRates ? "Kolejne tego dnia miesiąca, przypomnienie o 9:00. Pożyczka już trwa? Wpisz dawną datę." : "Przypomnienie o 9:00."}
          error={err("due")}
        >
          {(c) => (
            <Input
              {...c}
              type="date"
              value={due}
              min={inRates ? OLDEST_FIRST_RATE : today}
              className={cn("shake-invalid", c.className)}
              onChange={(e) => { setDue(e.target.value); setError(null); }}
            />
          )}
        </Field>
      )}

      {running && (
        <Field label="Raty już wpłacone" error={err("paid")} hint="Zapisze je jako jedną spłatę. 0 — jeszcze żadna.">
          {(c) => (
            <Input
              {...c}
              inputMode="numeric"
              value={paidRates}
              className={cn("shake-invalid tabular-nums", c.className)}
              onChange={(e) => { setPaidText(e.target.value.replace(/\D/g, "").slice(0, 2)); setError(null); }}
            />
          )}
        </Field>
      )}

      <Button type="submit" className="w-full h-11 gap-2">
        <HandCoins className="size-4" aria-hidden />
        Zapisz wpis
      </Button>
    </form>
  );
}

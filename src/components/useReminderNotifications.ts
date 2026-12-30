import { createElement, useEffect, useRef } from "react";
import { holdTabRole, NOTIFY_ROLE } from "@/lib/tabLock";
import { ReminderDueToast } from "@/components/ReminderDueToast";
import { eveningTime, snoozeTimes } from "@/lib/reminderAgenda";
import { notificationSnoozeAt, reminderFields } from "@/lib/reminderActions";
import { pushPrefs } from "@/lib/push/prefs";
import { SNOOZE_BUTTON_LABEL } from "@/lib/snoozeChoice";
import { runDoneEffects } from "@/lib/reminderDoneEffects";
import { toastWithUndo } from "@/lib/undoToast";
import { doneTarget, ruleOf, snoozeTarget } from "@/lib/reminderRepeat";
import { formatReminderShort } from "@/lib/reminderTime";
import { notePath } from "@/lib/viewRoute";
import { toast } from "sonner";
import { pluralPl } from "@/lib/plural";
import type { Note } from "@/hooks/useNotes";
import { seriesDay } from "@/lib/reminderRepeat";
import { planDueReminders, type DueStep } from "@/lib/reminderDue";
import { onNotificationInput } from "@/lib/notificationInput";
import { parseNaturalDate } from "@/lib/parseNaturalDate";
import { loadFired, saveFired, reconcileFired } from "@/lib/firedReminders";
import { showSystemNotification } from "@/lib/systemNotification";
import { pushKey } from "@/lib/push/shown";
import { noteActionKey, takeActionMark } from "@/lib/actionMark";
import { parsePendingAction, withoutActionParam } from "@/lib/notificationAction";
import { leadKey, leadPhrase, loadFiredLeads, planLeadReminders, saveFiredLeads } from "@/lib/reminderLead";
import { useLatestRef } from "@/hooks/useLatestRef";
import { cancelWaiting, showWhenFree } from "@/lib/toastWhenFree";
import { reminderText } from "@/lib/plainText";

/** Dymek terminu w aplikacji — stały id na notatkę, żeby akcja z powiadomienia mogła go zamknąć. */
const dueToastId = (noteId: string) => `reminder-due-${noteId}`;

/** Chowa dymek na czas otwartego okna; `false` — już go nie ma (zamknięty albo załatwiony), więc nie wraca. */
function hideToast(id: string): boolean {
  if (!toast.getToasts().some((t) => t.id === id)) return false;
  toast.dismiss(id);
  return true;
}

/**
 * „Gotowe” na przypomnieniu. Seria przechodzi do następnego wystąpienia (`doneTarget`); koniec serii
 * albo zwykłe przypomnienie zapisuje `null`. Nowy termin serii czyści odłożenie (brak `reminderBase`).
 */
function markDone(
  note: Note,
  now: number,
  fire: (id: string, nextReminder: number | null, reminderDay?: number, reminderBase?: number) => void,
) {
  const next = doneTarget(note, now);
  if (next === null) fire(note.id, null);
  else fire(note.id, next, seriesDay(note), undefined);
}

/**
 * Przycisk powiadomienia działa na terminie, który dzwonił (`firedAt`). Seria po odpaleniu stoi już na następnym
 * wystąpieniu — `true` znaczy, że „Gotowe” nie ma czego przesuwać, a „Odłóż” liczy od `firedAt`.
 */
export const seriesMovedOn = (note: Note, firedAt: number | undefined): firedAt is number =>
  firedAt !== undefined && note.reminder !== null && firedAt < note.reminder && note.reminderBase !== firedAt && ruleOf(note).kind !== "none";
/** Termin z klucza powiadomienia `n:<id>:<termin>`. */
const firedAtOf = (key: unknown): number | undefined => {
  const at = typeof key === "string" && key.startsWith("n:") ? Number(key.slice(key.lastIndexOf(":") + 1)) : NaN;
  return Number.isSafeInteger(at) && at > 0 ? at : undefined;
};

export function useReminderNotifications(
  notes: Note[],
  /**
   * `reminderDay` zostaje z notatki — przesunięcie serii nie zmienia jej dnia. `reminderBase` — termin serii,
   * gdy odkładamy jedno wystąpienie (`snoozeTarget`); bez niego zapis to zwykły termin.
   */
  onReminderFired: (id: string, nextReminder: number | null, reminderDay?: number, reminderBase?: number) => void,
  onOpen?: (id: string) => void,
  /** Ostatni termin serii właśnie wystrzelił — seria staje się jednorazowa. */
  onSeriesEnded?: (id: string) => void,
  /** Notatki z kosza: nie odpalają, ale ich wpis „już odpalone” ma przetrwać do przywrócenia. */
  trashed: Note[] = [],
  /** Kilka terminów naraz (np. po otwarciu aplikacji): jeden zbiorczy dymek z „Zobacz” zamiast stosu. */
  onShowAll?: () => void,
  /** Notatki są już wczytane. Wcześniej pusta lista skasowałaby rejestr „już pokazane” i dymek wracałby przy każdym otwarciu. */
  ready = true,
) {
  const showAllRef = useLatestRef(onShowAll);
  const firedRef = useRef(loadFired());
  /** Odpalone, ale dymek jeszcze czeka: na dysk trafią przy pokazaniu, więc zamknięcie aplikacji nie zgubi terminu. */
  const unseenRef = useRef(new Set<string>());
  /** Zbiorczy dymek na telefonie: jego terminy i to, czy czeka. Druga partia dołącza do czekającej, zamiast ją zastąpić. */
  const groupRef = useRef<{ steps: DueStep[]; waiting: boolean }>({ steps: [], waiting: false });
  /**
   * B2.13 planu końcowego (Z-7.2): powiadomienie systemowe pokazuje tylko karta z rolą `NOTIFY_ROLE` — przy kilku kartach
   * nie dubluje się (dymek w aplikacji zostaje w każdej). Do rozstrzygnięcia roli karta prowadzi: lepiej raz za dużo niż wcale.
   */
  const leaderRef = useRef(true);
  useEffect(() => holdTabRole(NOTIFY_ROLE, () => { leaderRef.current = true; }, () => { leaderRef.current = false; }), []);
  const onOpenRef = useLatestRef(onOpen);
  const notesRef = useLatestRef(notes);
  const firedCbRef = useLatestRef(onReminderFired);
  const seriesEndedRef = useLatestRef(onSeriesEnded);
  const trashedRef = useLatestRef(trashed);
  // id → termin już obsłużony (`planDueReminders`), żeby opóźniony zapis nie odpalił go drugi raz.
  const handledRef = useRef(new Map<string, number>());
  // Wcześniejsze sygnały już pokazane (T 3.2): `id:termin`, żeby każde wystąpienie serii dostało swój.
  const firedLeadsRef = useRef(loadFiredLeads());

  const handleFromNotification = (note: Note) => {
    cancelWaiting(dueToastId(note.id));
    toast.dismiss(dueToastId(note.id));
    if (note.reminder) handledRef.current.set(note.id, note.reminder);
  };

  // Przyciski akcji z powiadomienia systemowego (public/sw-notifications.js).
  // T 1.5: odłożenie i „Gotowe” działają też na prywatnej notatce — zmieniają tylko pola terminu
  // (jawna projekcja), więc skarbiec nie musi być odblokowany. Treści nie czytamy ani nie zapisujemy.
  const applyActionRef = useRef((note: Note, action: string, firedAt?: number) => {
    const moved = seriesMovedOn(note, firedAt);
    // Zimny start z przycisku w alarmie: w APK akcja przychodzi po wczytaniu danych, gdy sprawdzenie terminów
    // zdążyło już pokazać dymek — zamykamy go. Z adresu `?akcja=` jest odwrotnie: sprawdzenie widzi jeszcze stary
    // termin (zapis dochodzi w następnym renderze) — wpis „obsłużone” nie pozwala mu odpalić dymku.
    handleFromNotification(note);
    // „Cofnij” w dymku przywraca poprzednie pola terminu, jak przy zbiorczym odłożeniu (plan 3.1).
    const restore = () => firedCbRef.current(note.id, note.reminder, note.reminderDay, note.reminderBase);
    // `snooze10` to przycisk „Odłóż” (nazwa z czasów jednej opcji): odkłada o rodzaj zapamiętany w C5, domyślnie 10 min.
    if (action === "snooze10") {
      const now = Date.now();
      const at = notificationSnoozeAt(pushPrefs.get().snooze ?? "in10", now);
      const t = snoozeTarget(moved ? { ...note, reminder: firedAt, reminderBase: undefined } : note, at, now);
      firedCbRef.current(note.id, t.reminder, seriesDay(note), t.reminderBase);
      toastWithUndo(`Odłożono do ${formatReminderShort(at)}`, restore, { id: `reminder-snooze-${note.id}`, rows: [note.id] });
    } else if (action === "done") {
      if (!moved) markDone(note, Date.now(), firedCbRef.current);
      const undoEffects = runDoneEffects(moved ? { ...note, reminder: firedAt } : note);
      toastWithUndo("Przypomnienie odhaczone", () => { restore(); undoEffects(); }, { id: `reminder-done-${note.id}`, rows: [note.id] });
    }
  });
  useEffect(() => {
    const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    if (!sw) return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; action?: string; noteId?: string; key?: string } | null;
      if (d?.type !== "notification-action" || typeof d.noteId !== "string") return;
      const note = notesRef.current.find((n) => n.id === d.noteId);
      if (note && d.action) applyActionRef.current(note, d.action, firedAtOf(d.key));
    };
    sw.addEventListener("message", onMessage);
    return () => sw.removeEventListener("message", onMessage);
  }, [notesRef]);

  // A5: „Odłóż do…” wpisane w powiadomieniu alarmu (APK) — ten sam parser co w oknie „Odłóż do…” na kaflu.
  // Notatka może się jeszcze wczytywać (zimny start z powiadomienia) — wtedy odpowiedź czeka na nią w `pendingInputRef`.
  const pendingInputRef = useRef<{ text: string; noteId: string; key?: string }[]>([]);
  const applySnoozeAtRef = useRef((note: Note, text: string, firedAt?: number) => {
    const now = Date.now();
    const at = parseNaturalDate(text, new Date(now))?.getTime() ?? null;
    if (at === null || at <= now) {
      toast.error(`Nie rozpoznano terminu „${text.slice(0, 40)}”`, {
        description: "Przypomnienie zostało bez zmian. Wpisz np. „jutro 9:00” albo „piątek 8:00”.",
        action: { label: "Otwórz", onClick: () => onOpenRef.current?.(note.id) },
      });
      return;
    }
    handleFromNotification(note);
    const restore = () => firedCbRef.current(note.id, note.reminder, note.reminderDay, note.reminderBase);
    const t = snoozeTarget(seriesMovedOn(note, firedAt) ? { ...note, reminder: firedAt, reminderBase: undefined } : note, at, now);
    firedCbRef.current(note.id, t.reminder, seriesDay(note), t.reminderBase);
    toastWithUndo(`Odłożono do ${formatReminderShort(at)}`, restore, { id: `reminder-snooze-${note.id}`, rows: [note.id] });
  });
  useEffect(() => onNotificationInput("snooze-at", ({ text, noteId, key }) => {
    const note = notesRef.current.find((n) => n.id === noteId);
    if (note) applySnoozeAtRef.current(note, text, firedAtOf(key));
    else pendingInputRef.current.push({ text, noteId, key });
  }), [notesRef]);
  useEffect(() => {
    if (!pendingInputRef.current.length) return;
    pendingInputRef.current = pendingInputRef.current.filter(({ text, noteId, key }) => {
      const note = notes.find((n) => n.id === noteId);
      if (note) applySnoozeAtRef.current(note, text, firedAtOf(key));
      return !note;
    });
  }, [notes]);

  // Akcja z powiadomienia przy zamkniętej aplikacji: worker otworzył `/notatka/<id>?akcja=…`.
  // Notatki wczytują się z IndexedDB chwilę po starcie — wykonujemy akcję, gdy notatka się pojawi.
  const pendingActionRef = useRef(typeof window !== "undefined" ? parsePendingAction(window.location.pathname, window.location.search) : null);
  useEffect(() => {
    const pending = pendingActionRef.current;
    if (!pending) return;
    const note = notes.find((n) => n.id === pending.noteId);
    if (!note) return;
    pendingActionRef.current = null;
    history.replaceState(history.state, "", window.location.pathname + withoutActionParam(window.location.search) + window.location.hash);
    // Dymek o tym terminie nie ma wyskoczyć, zanim znacznik odpowie.
    if (note.reminder) handledRef.current.set(note.id, note.reminder);
    void takeActionMark(noteActionKey(pending.action, note.id)).then((trusted) => {
      const run = () => {
        const live = notesRef.current.find((n) => n.id === note.id);
        if (live) applyActionRef.current(live, pending.action);
      };
      if (trusted) { run(); return; }
      // Adres mógł przyjść z linku na obcej stronie: bez znacznika od workera pytamy, zamiast zmieniać termin.
      handledRef.current.delete(note.id);
      const name = note.locked ? "z notatki prywatnej" : `„${note.title.trim().slice(0, 60) || "Bez tytułu"}”`;
      const done = pending.action === "done";
      toast(done ? `Odhaczyć termin ${name}?` : `Odłożyć termin ${name}?`, { duration: 20_000, action: { label: done ? "Odhacz" : "Odłóż", onClick: run } });
    });
  }, [notes, notesRef]);

  useEffect(() => {
    if (!ready) return;
    const persistFired = () => saveFired(new Set([...firedRef.current].filter((id) => !unseenRef.current.has(id))));
    /**
     * Dymek może czekać albo wrócić po zamknięciu okna. Gdy termin zmienił się w międzyczasie, stary dymek nie może
     * go nadpisać: `null`. Seria ma po odpaleniu termin `next`; akcje liczą się od wystąpienia, które dzwoniło.
     */
    const liveNote = (note: Note, kind: "once" | "series", next: number | null): Note | null => {
      const n = notesRef.current.find((x) => x.id === note.id);
      if (!n || n.trashed || (n.reminder !== note.reminder && !(kind === "series" && next !== null && n.reminder === next))) return null;
      return { ...n, reminder: note.reminder, reminderBase: note.reminderBase };
    };
    function check() {
      const now = Date.now();

      // Wpis „już odpalone” ma sens tylko dopóki termin jest w przeszłości.
      // Przesunięcie go w przyszłość (edycja, przeciągnięcie w kalendarzu)
      // musi pozwolić przypomnieniu wystrzelić ponownie.
      const { next, changed } = reconcileFired(firedRef.current, [...notes, ...trashedRef.current], now);
      if (changed) {
        firedRef.current = next;
        for (const id of unseenRef.current) if (!next.has(id)) unseenRef.current.delete(id);
        persistFired();
      }
      const fired = firedRef.current;
      // Decyzja, co odpalić, jest w `planDueReminders` (czysta, testowana): seria zaległa o kilka cykli
      // daje jeden krok z liczbą pominiętych wystąpień, a nie stos dymków.
      // Wpis „obsłużone” żyje tylko, dopóki notatka ma stary termin; po zmianie terminu albo usunięciu notatki znika.
      for (const [id, obsluzony] of handledRef.current) {
        if (!notes.some((n) => n.id === id && n.reminder === obsluzony)) handledRef.current.delete(id);
      }
      const steps = planDueReminders(notes, fired, now, handledRef.current);
      const due = steps.map((s) => s.note);
      const mobile = window.matchMedia("(max-width: 767px)").matches;

      // T 3.2: „Za godzinę: …” przed terminem. Sam termin i tak zadzwoni o swojej porze (niżej).
      const leads = planLeadReminders(notes, firedLeadsRef.current, now);
      for (const n of leads) {
        firedLeadsRef.current.add(leadKey(n.id, n.reminder!));
        const name = n.locked ? "przypomnienie z notatki prywatnej" : n.title.trim() || "Bez tytułu";
        const title = `${leadPhrase(n.reminderLead!)}: ${name}`;
        toast(title, {
          id: `reminder-lead-${n.id}`,
          description: formatReminderShort(n.reminder!),
          duration: 15000,
          action: onOpenRef.current ? { label: "Otwórz", onClick: () => onOpenRef.current?.(n.id) } : undefined,
          position: mobile ? "top-center" : undefined,
        });
        // Ten sam `tag` co termin: powiadomienie o samej porze zastąpi wcześniejsze, zamiast dokładać drugie.
        if (leaderRef.current) showSystemNotification(title, {
          body: formatReminderShort(n.reminder!),
          tag: n.id,
          key: pushKey.noteLead(n.id, n.reminder!),
          url: notePath(n.id),
          data: { noteId: n.id, ...(n.reminder ? { key: `n:${n.id}:${n.reminder}` } : {}) },
        });
      }
      if (leads.length > 0 || firedLeadsRef.current.size > 0) saveFiredLeads(firedLeadsRef.current, now, leads.length > 0);
      // Stos kilku dymków u góry zasłaniał nagłówek i treść na każdej trasie — przy ≥ 2 jeden dymek.
      const grouped = due.length >= 2;
      /** Zbiorczy dymek rusza po pętli niżej: dopiero tam terminy trafiają do `unseenRef`, z którego pokazanie je zdejmuje. */
      let announceGroup: (() => void) | undefined;
      if (grouped) {
        const showGroup = () => {
          // Dymek mógł czekać na zamknięcie okna: terminy załatwione w międzyczasie już się nie liczą.
          const due = groupRef.current.steps.filter((s) => liveNote(s.note, s.kind, s.next)).map((s) => s.note);
          if (!due.length) return;
          const names = due.slice(0, 3).map((n) => (n.locked ? "Notatka prywatna" : n.title.trim() || "Bez tytułu"));
          const rest = due.length - names.length;
          // T 2.3: „Odłóż wszystkie o godzinę” odkłada każde wystąpienie jednym kliknięciem; „Cofnij” w toaście
          // przywraca wszystkie naraz. „Zobacz” zostaje jako drugi przycisk dymku.
          const snapshot = due.map((n) => ({ note: n, prev: reminderFields(n) }));
          toast(`${due.length} ${pluralPl(due.length, ["przypomnienie czeka", "przypomnienia czekają", "przypomnień czeka"])}`, {
            id: "reminders-due",
            description: names.join(" · ") + (rest > 0 ? ` i ${rest} więcej` : ""),
            duration: 30000,
            action: {
              label: "Odłóż wszystkie o godzinę",
              onClick: () => {
                const now = Date.now();
                const at = snoozeTimes(now).inHour;
                for (const { note } of snapshot) {
                  const t = snoozeTarget(note, at, now);
                  firedCbRef.current(note.id, t.reminder, seriesDay(note), t.reminderBase);
                }
                toastWithUndo(`Odłożono ${snapshot.length} o godzinę`, () => {
                  for (const { note, prev } of snapshot) firedCbRef.current(note.id, prev.reminder, prev.reminderDay, prev.reminderBase);
                }, { id: "reminders-due-snooze", rows: snapshot.map((s) => s.note.id) });
              },
            },
            cancel: showAllRef.current ? { label: "Zobacz", onClick: () => showAllRef.current?.() } : undefined,
            position: mobile ? "top-center" : undefined,
          });
        };
        announceGroup = () => {
          const g = groupRef.current;
          const kept = g.waiting ? g.steps.filter((old) => !steps.some((s) => s.note.id === old.note.id)) : [];
          groupRef.current = { steps: [...kept, ...steps], waiting: true };
          showWhenFree("reminders-due", () => {
            groupRef.current.waiting = false;
            for (const s of groupRef.current.steps) unseenRef.current.delete(s.note.id);
            persistFired();
            showGroup();
          }, () => (groupRef.current.waiting = hideToast("reminders-due")));
        };
      }

      for (const { note, kind, next, missed } of steps) {
        if (note.reminder) {
          // Ten termin jest obsłużony: zapis przesunięcia może jeszcze nie dotrzeć do listy notatek.
          handledRef.current.set(note.id, note.reminder);
          // One-shot reminders are marked fired forever; repeating ones are
          // rescheduled below, so the same id can fire again next cycle.
          if (kind === "once") {
            fired.add(note.id);
            unseenRef.current.add(note.id);
            persistFired();
          }

          const times = snoozeTimes(now);
          const evening = eveningTime(now);
          const when = missed > 0 ? `${formatReminderShort(note.reminder)} · pominięto ${missed}` : formatReminderShort(note.reminder);
          const body = note.locked ? "" : reminderText(note).slice(0, 120);
          const live = () => liveNote(note, kind, next);
          const act = (fn: (n: Note) => void) => () => { const n = live(); if (n) fn(n); else toast("Termin zmienił się w międzyczasie", { description: "Zostaje nowy termin." }); };
          const snoozeTo = (at: number) => act((n) => { const t = snoozeTarget(n, at, now); firedCbRef.current(n.id, t.reminder, seriesDay(n), t.reminderBase); });
          const showDue = () => toast.custom((id) => createElement(ReminderDueToast, {
            toastId: id,
            // Notatka prywatna: ani tytułu, ani treści w dymku (projekcja jest pusta, a tu jawnie nazywamy powód).
            title: note.locked ? "Przypomnienie z notatki prywatnej" : note.title || "Przypomnienie",
            when,
            description: body,
            compact: mobile,
            // Odłożenie przesuwa termin w przyszłość, więc `reconcileFired`
            // zdejmie wpis „już odpalone” i przypomnienie wystrzeli ponownie.
            // Seria: odkładamy tylko to wystąpienie (`snoozeTarget`), reszta serii zostaje.
            onSnooze10: snoozeTo(times.in10min),
            onSnoozeTomorrow: snoozeTo(times.tomorrow9),
            onSnoozeHour: snoozeTo(times.inHour),
            onSnoozeEvening: evening === null ? undefined : snoozeTo(evening),
            onDone: act((n) => {
              markDone(n, Date.now(), firedCbRef.current);
              runDoneEffects(n);
            }),
            onOpen: () => onOpenRef.current?.(note.id),
          }), {
            id: dueToastId(note.id),
            duration: 30000,
            // Telefon: u góry, jak powiadomienia systemu — na dole zasłaniało
            // „Zapisz” w edytorze, dolną nawigację i bywało pod klawiaturą.
            position: mobile ? "top-center" : undefined,
          });
          // Dymek nie wchodzi na otwarte okno ani pisanie, także na komputerze (U4.2); powiadomienie systemowe (niżej) nie czeka.
          if (!grouped) showWhenFree(dueToastId(note.id), () => {
            if (unseenRef.current.delete(note.id)) persistFired();
            if (live()) showDue();
          }, () => hideToast(dueToastId(note.id)));

          // Przyciski w powiadomieniu działają przez SW → wiadomość do otwartej karty (niżej).
          // Przy zamkniętej aplikacji termin wysyła serwer push (`lib/push/`), jeśli jest włączony —
          // klucz `pushKey.note` nie pozwala pokazać go tu drugi raz.
          if (leaderRef.current) showSystemNotification(note.locked ? "Przypomnienie z notatki prywatnej" : note.title || "NOTKI — Przypomnienie", {
            body: note.locked ? "Otwórz notki i odblokuj skarbiec, aby zobaczyć notatkę." : body || "Czas na tę notatkę!",
            tag: note.id,
            key: pushKey.note(note.id, note.reminder),
            url: notePath(note.id),
            requireInteraction: true,
            data: { noteId: note.id, ...(note.reminder ? { key: `n:${note.id}:${note.reminder}` } : {}) },
            actions: [
              { action: "snooze10", title: SNOOZE_BUTTON_LABEL[pushPrefs.get().snooze ?? "in10"] },
              { action: "done", title: "Gotowe" },
            ],
          });

          if (kind === "series") {
            if (next !== null) firedCbRef.current(note.id, next, seriesDay(note));
            else {
              // Ostatni termin: zostaje jak odpalone jednorazowe przypomnienie.
              fired.add(note.id);
              persistFired();
              seriesEndedRef.current?.(note.id);
            }
          }
        }
      }
      announceGroup?.();
    }

    check();
    const interval = setInterval(check, 15000);
    return () => clearInterval(interval);
  }, [notes, notesRef, firedCbRef, onOpenRef, seriesEndedRef, showAllRef, trashedRef, ready]);
}

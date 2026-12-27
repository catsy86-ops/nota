import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { PinsOnPlan } from "./PinsOnPlan";
import { TriangleAlert, CircleCheck, NotebookPen, Trash } from "lucide-react";
import { EntryPhotoSection } from "./entry/EntryPhotoSection";
import { pastedImageFiles } from "@/lib/clipboardPaste";
import { usePhotoUi } from "./entry/usePhotoUi";
import { EntryStageSection } from "./entry/EntryStageSection";
import { EntryTextField } from "./entry/EntryTextField";
import { EntryToolsSection } from "./entry/EntryToolsSection";
import { EntryWhereWhen } from "./entry/EntryWhereWhen";
import { useEntryPhotos } from "./entry/useEntryPhotos";
import { useEntrySite } from "./entry/useEntrySite";
import { useLocate } from "./entry/useLocate";
import type { FormFields } from "./entry/entryForm";
import { isRunning } from "@/lib/study/pressureTest";
import { parkBareDraftTest, parkTest } from "@/lib/study/parkedTests";
import { CLOSED_PANELS, panelsReducer } from "@/lib/study/entryPanels";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toastWithUndo } from "@/lib/undoToast";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { useIsMobile } from "@/hooks/use-mobile";
import { RECORD_INSTEAD_TOAST, useDictation } from "@/hooks/useDictation";
import { JOURNAL_MAX_RECORDINGS } from "@/lib/study/journalEntry";
import { canRecordVoice } from "@/lib/voiceSupport";
import { useStableFn } from "@/hooks/useLatestRef";
import { addJournalEntry, columnOf, getStudy, revertJournalEntry, setSiteGeo, setSiteStages, updateJournalEntry, useSiteDirectory, type JournalKind, useStudyJournal, useStudySlice } from "@/lib/study/store";
import { TRASHED_HINT, trashJournalEntry, undoTrashEntry } from "@/lib/study/journalTrash";
import { clearJournalDraft, EMPTY_DRAFT, draftElsewhere, draftSiteName, draftSitePin, getJournalDraft, moveEmptyDraft, patchJournalDraft, useJournalDraft } from "@/lib/study/draft";
import { getEditDraft, putEditDraft, type JournalEditForm } from "@/lib/study/editDraft";
import { closeJournalSheet, discardJournalEdit, openJournalEdit, getJournalEditBase, getJournalEditForm, markFreshEntry, patchJournalEditForm, takeVoiceRequest, useJournalEditForm, useJournalSheet } from "@/lib/study/entrySheet";
import { KIND_LABEL, recentSiteTexts, yesterdaySiteText } from "@/lib/study/journalView";
import { entrySiteId, findSiteByName, siteKey } from "@/lib/study/sites";
import { tradeOf, tradePack } from "@/lib/study/trades/registry";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { TradeContext } from "./tradeContext";
import { setSiteSupply, useVan } from "@/lib/study/vanStore";
import { nearestSite } from "@/lib/study/geo";
import { lastSiteMaterial, suggestFittingNames } from "@/lib/study/fittings";
import { editDemotesTopic, editSavedMessage, newEntryMessage, shouldOfferSiteGeo } from "@/lib/study/entrySheetRules";
import { applySpokenEntry } from "@/lib/study/spokenEntryApply";
import { siteStages, toggleStage } from "@/lib/study/stages";
import { DelayedSpinner } from "@/components/DelayedSpinner";
import { useTrackUse } from "@/lib/study/usage";
import { cardVariant } from "@/components/ui/card";

export function KindIcon({ kind, className = "size-4" }: { kind: JournalKind; className?: string }) {
  if (kind === "ok") return <CircleCheck className={cn(className, "shrink-0 text-success-ink")} aria-hidden />;
  if (kind === "problem") return <TriangleAlert className={cn(className, "shrink-0 text-warning-ink")} aria-hidden />;
  return <NotebookPen className={cn(className, "shrink-0 text-muted-foreground")} aria-hidden />;
}

/** Ile zapis czeka na ostatnie zdanie po zatrzymaniu dyktowania; potem zapisuje to, co jest. */
const DICTATION_WAIT_MS = 2500;

/** Zaznaczony rodzaj: kolor rodzaju na ramce i tle — na budowie widać go kątem oka. */
const KIND_ON: Record<JournalKind, string> = {
  ok: "border-success-ink/70 bg-success/10",
  problem: "border-warning bg-warning/10",
  note: "border-foreground/40 bg-muted",
};

/**
 * Wpis z budowy w arkuszu: na telefonie od dołu (nad klawiaturą, kciukiem), na komputerze
 * z boku. Najpierw to, co na budowie robi się zawsze — rodzaj, tekst, zdjęcie; temat z listą
 * kontrolną jest zwinięty, chyba że wpis zaczyna się z karty tematu. Nowy wpis to szkic
 * (`draft.ts`): zamknięcie nie gubi tekstu ani zdjęć. Ten sam arkusz poprawia zapisany wpis
 * (`openJournalEdit`) — wtedy na formularzu edycji, a w stopce jest też „Usuń”.
 * Części: miejsce i czas, etap, tekst, zdjęcia i nagrania, „Dodaj do wpisu” (`entry/`); tu zostaje zapis.
 */
export function JournalEntrySheet({ onPractice }: { onPractice: (topicId: string) => void }) {
  // Fokus po otwarciu idzie na tytuł, nie na pole tekstu: na telefonie pole od razu wywołałoby klawiaturę.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { open, topicFirst, editing, restored } = useJournalSheet();
  useTrackUse("wpis", open);
  // Otwarta edycja: dymek „Zmiany wpisu nie są zapisane” już nic nie mówi, a zasłaniałby tytuł.
  useEffect(() => { if (editing) toast.dismiss("journal-edit-kept"); }, [editing]);
  const isMobile = useIsMobile();
  const journal = useStudyJournal();
  const studySite = useStudySlice((s) => s.site);
  const draft = useJournalDraft();
  const editForm = useJournalEditForm();
  const isEdit = editing !== null && editForm !== null;
  const form: FormFields = isEdit ? editForm : draft;
  const { topic, kind, text, images } = form;
  // Czytane na świeżo (zdjęcia obrabiają się asynchronicznie). Z id wpisu: zdjęcie gotowe po zamknięciu arkusza trafia
  // do niezapisanych zmian tego wpisu, a nie do innego, otwartego w międzyczasie.
  const editId = isEdit ? editForm.id : null;
  const dir = useSiteDirectory();
  const siteIdOf = useStableFn((name: string) => findSiteByName(dir, name)?.id);
  const getForm = (): FormFields => (editId ? getJournalEditForm(editId) ?? EMPTY_DRAFT : getJournalDraft());
  const patchDraft = (p: Partial<FormFields>) => {
    // Bieżąca budowa na świeżo: jedna wypowiedź zmienia budowę i zaraz potem kolejne pola, w tym samym renderze.
    const now = getStudy().site;
    patchJournalDraft({ ...draftSitePin(now, siteIdOf(now)), ...p });
  };
  const patch = (p: Partial<FormFields>) => (editId ? patchJournalEditForm(p as Partial<JournalEditForm>, editId) : patchDraft(p));
  /** Budowa edytowanego wpisu: niezmieniona idzie po id karty, więc zmiana nazwy budowy w międzyczasie nie zakłada drugiej. */
  const editSiteName = (f: JournalEditForm): string => {
    const base = getJournalEditBase();
    if (!base || f.site !== base.site) return f.site;
    const id = entrySiteId(base);
    return dir.find((s) => s.id === id)?.name ?? f.site;
  };
  const site = isEdit ? editSiteName(editForm) : draftSiteName(draft, studySite, dir);
  /** Moment wpisu; `null` = chwila zapisu (tylko nowy wpis). */
  const at = isEdit ? editForm.at : draft.at;
  const photos = useEntryPhotos({ getForm, patch, editId, site });
  const { processing } = photos;
  // Pusty wpis: komunikat przy polu (czytany przez czytnik), nie tylko dymek. Znika przy pisaniu.
  const [emptyAttempt, setEmptyAttempt] = useState(false);
  // Ochrona przed podwójnym zapisem (dwa szybkie stuknięcia przy zamykaniu arkusza).
  const submittingRef = useRef(false);
  const [editingWhen, setEditingWhen] = useState(false);
  /** Zapis czeka na ostatnie zdanie dyktowania. */
  const [finishing, setFinishing] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const setText = (next: string | ((prev: string) => string)) =>
    patch({ text: typeof next === "function" ? next(getForm().text) : next });

  /** Klucz sesji arkusza: otwarcie, zamknięcie albo inny wpis zamyka pola w trakcie edycji (budowa, „Kiedy”, temat). */
  const session = `${open}|${topicFirst}|${editing}`;
  // Nowa sesja arkusza zwija pole daty — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [seenSession, setSeenSession] = useState(session);
  if (seenSession !== session) {
    setSeenSession(session);
    setEditingWhen(false);
  }
  // Panele „Dodaj do wpisu” i widok zdjęć żyją tu, nie w sekcjach: treść arkusza odmontowuje się przy zamknięciu,
  // a otwarta sekcja i podpis w trakcie pisania mają przeżyć zamknięcie szkicu.
  const [panels, dispatchPanels] = useReducer(panelsReducer, CLOSED_PANELS);
  const photoUi = usePhotoUi();
  // Arkusz otwarty z karty tematu rozwija temat; zwykłe otwarcie go zwija.
  useEffect(() => { if (open) dispatchPanels({ type: "set", panel: "topic", open: topicFirst }); }, [session, open, topicFirst]);

  const recentSites = useMemo(() => dir.filter((s) => s.archived === undefined).map((s) => s.name), [dir]);
  const siteEditor = useEntrySite({ site, siteIdOf, editId, recentSites, reset: session, getForm, patch });
  const { commitSite, pickSite, siteChips } = siteEditor;
  /** Karta budowy wybranej w polu (brak = bez budowy albo nieznana nazwa) — dla podpowiedzi tekstu i etapów. */
  const siteCard = useMemo(() => findSiteByName(dir, site), [dir, site]);
  // Branża wpisu: z karty budowy, a bez karty — domyślna (taką dostanie nowa budowa).
  const { on: enabledTrades, def: defTrade } = useTradePrefs();
  const trade = siteCard ? tradeOf(siteCard) : defTrade;
  const pack = tradePack(trade);
  /** Materiał z poprzednich wpisów tej samej branży — podpowiedzi nazw (H1.1). Przy jednej branży bierze się cały dziennik. */
  const history = useMemo(() => {
    if (enabledTrades.length === 1 && enabledTrades[0] === trade) return journal;
    const trades = new Map(dir.map((s) => [s.id, tradeOf(s)]));
    return journal.filter((e) => (trades.get(entrySiteId(e)) ?? defTrade) === trade);
  }, [journal, dir, trade, defTrade, enabledTrades]);
  const fittingHistory = useMemo(() => history.map((e) => e.fittings), [history]);
  const pipeHistory = useMemo(() => history.map((e) => e.pipes), [history]);
  // W1.4: „Jak ostatnio” — materiał z ostatniego wpisu tej budowy; tylko przy nowym wpisie.
  // Tylko przy otwartym nowym wpisie — arkusz jest zamontowany cały czas, a dziennik zmienia się też przez synchronizację.
  const siteIdForLast = open && !isEdit ? siteCard?.id ?? siteKey(site) : "";
  const lastMaterial = useMemo(() => lastSiteMaterial(journal, siteIdForLast), [journal, siteIdForLast]);
  const siteId = siteCard?.id ?? "";
  // H1.3: skąd materiał — „z auta” (domyślnie, H-1) albo dostawa na budowę; karta pamięta ostatni wybór.
  const van = useVan();
  const supplySiteId = siteCard?.id ?? (site.trim() ? siteKey(site) : "");
  const [supplyChoice, setSupplyChoice] = useState<"site" | "van" | null>(null);
  const supplyKey = `${open}|${editing ?? ""}`;
  // Otwarcie albo inny wpis: skąd materiał — od nowa — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [seenSupplyKey, setSeenSupplyKey] = useState(supplyKey);
  if (seenSupplyKey !== supplyKey) {
    setSeenSupplyKey(supplyKey);
    setSupplyChoice(null);
  }
  const editedEntry = isEdit ? journal.find((e) => e.id === editing) : undefined;
  const supply: "site" | "van" = isEdit ? editForm.supply ?? "van" : supplyChoice ?? van.siteSupply[supplySiteId] ?? "van";
  const hasMaterial = (form.fittings?.length ?? 0) > 0 || (form.pipes?.length ?? 0) > 0;
  const rememberSupply = () => { if (hasMaterial && supplySiteId) setSiteSupply(supplySiteId, supply); };
  /** Najbliższe nieodhaczone etapy budowy — przy „Zrobione” do odhaczenia jednym stuknięciem. */
  const nextStages = useMemo(() => (siteCard ? siteStages(siteCard).filter((s) => s.done === undefined).slice(0, 3) : []), [siteCard]);
  /** Etap zamknięty tym wpisem (nazwa z karty); `null` = bez etapu albo etap usunięty z karty. */
  const entryStage = form.stage && siteCard ? siteStages(siteCard).find((s) => s.id === form.stage) ?? null : null;

  /** Odhacza etap w karcie od razu i przypina do niego wpis (jego zdjęcia idą do protokołu przy etapie). */
  function markStage(id: string) {
    if (!siteCard) return;
    const before = siteStages(siteCard);
    const after = toggleStage(before, id, Date.now());
    const label = before.find((s) => s.id === id)?.name ?? "etap";
    haptic("success");
    setSiteStages(siteCard.id, after, before);
    patch({ stage: id });
    toastWithUndo(`Etap zrobiony: ${label}`, () => {
      setSiteStages(siteCard.id, before, after);
      if (getForm().stage === id) patch({ stage: null });
    });
  }
  /** Podpowiedzi tekstu tylko dla nowego, pustego wpisu z wybraną budową. */
  const textSuggestions = useMemo(() => (isEdit ? [] : recentSiteTexts(journal, siteId)), [isEdit, journal, siteId]);
  const yesterdayText = useMemo(() => (isEdit ? null : yesterdaySiteText(journal, siteId)), [isEdit, journal, siteId]);

  const geo = form.geo ?? null;
  const { locating, locate } = useLocate((g) => patch({ geo: g }));
  /** Budowa z zapisaną lokalizacją w promieniu 300 m — jeden dotyk zamiast wybierania. */
  const nearby = useMemo(() => (geo ? nearestSite(dir, geo) : null), [geo, dir]);

  /** Nazwy kształtek do dopasowania dyktowania (historia i podpowiedzi). */
  const knownFittings = useMemo(() => suggestFittingNames(fittingHistory, [], pack.material.pieceGroups?.flatMap((g) => g.items)), [fittingHistory, pack]);
  /** Wpis, przy którym zaczęto dyktować (`null` = nowy). */
  const dictationFor = useRef<string | null>(null);
  // Ręce zajęte robotą: dyktowanie dopisuje rozpoznane zdanie na końcu wpisu. Gdy w wypowiedzi padnie
  // budowa, rodzaj albo kształtki („Lipowa, problem, przeciek przy trójniku, kolano 16 cztery sztuki”),
  // trafiają do swoich pól, a do tekstu idzie reszta (`spokenEntry.ts`).
  const dictation = useDictation((spoken) => {
    // Ostatnie zdanie przychodzi po zatrzymaniu, czasem już po zamknięciu arkusza: trafia do wpisu, przy którym padło.
    const target = dictationFor.current;
    if (target !== editId) {
      const add = (t: string) => (t.trim() ? `${t.trimEnd()} ${spoken}` : spoken);
      if (target) patchJournalEditForm({ text: add(getJournalEditForm(target)?.text ?? "") }, target);
      else patchDraft({ text: add(getJournalDraft().text) });
      return;
    }
    applySpokenEntry(spoken, { setText, recentSites, knownFittings, site, dir, pickSite, patch, getForm });
  }, open && canRecordVoice() && form.recordings.length < JOURNAL_MAX_RECORDINGS ? () => photoUi.setRecording(true) : undefined);
  // Skrót „Wpis głosowy” (`?wpis=1&glos=1`): arkusz otwarty z żądaniem startuje dyktowanie od razu.
  // Bez zgody na usługę mowy pokaże się zwykłe pytanie o zgodę — zgodę zawsze daje kliknięcie.
  const { supported: dictationSupported, toggle: toggleDictation, stop: stopDictation, abort: abortDictation, listening: dictating } = dictation;
  useEffect(() => { if (dictating) dictationFor.current = editId; }, [dictating]); // eslint-disable-line react-hooks/exhaustive-deps -- wpis z chwili startu, nie bieżący
  // Zamknięcie arkusza (zapis, Esc, tło) kończy nasłuch: arkusz jest zamontowany cały czas, więc bez tego mikrofon
  // działał dalej i dopisywał mowę do szkicu następnego wpisu.
  useEffect(() => { if (!open && dictating) stopDictation(); }, [open, dictating, stopDictation]);
  // Tak samo nagrywanie: propozycja z dymka i niedokończony start nie mogą włączyć mikrofonu w następnym wpisie.
  const { setRecording } = photoUi;
  useEffect(() => { if (!open) { setRecording(false); toast.dismiss(RECORD_INSTEAD_TOAST); } }, [open, setRecording]);
  useEffect(() => {
    if (!open) return;
    const voice = takeVoiceRequest();
    // Szkic z innej budowy: bez samoczynnego nasłuchu, bo mowa dopisałaby się do cudzego wpisu.
    if (voice && dictationSupported && !draftElsewhere(getStudy().site)) toggleDictation();
  }, [open, dictationSupported, toggleDictation]);

  useEffect(() => {
    if (!open || editing) return;
    const now = getStudy().site;
    moveEmptyDraft(now, siteIdOf(now));
  }, [open, editing, siteIdOf]);

  function setAt(next: number | null) {
    if (isEdit) patchJournalEditForm({ at: next ?? Date.now() });
    else { const now = getStudy().site; patchJournalDraft({ ...draftSitePin(now, siteIdOf(now)), at: next }); }
  }

  function submit() {
    if (processing > 0 || submittingRef.current) return;
    // Zapis w trakcie dyktowania: ostatnie zdanie przychodzi dopiero po zatrzymaniu, więc zapis czeka na nie.
    if (dictating) { setFinishing(true); stopDictation(); return; }
    submittingRef.current = true;
    try { submitOnce(); } finally { submittingRef.current = false; }
  }

  const submitLatest = useStableFn(submit);
  useEffect(() => {
    if (!finishing) return;
    if (!dictating) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- koniec nasłuchu przychodzi z przeglądarki
      setFinishing(false);
      submitLatest();
      return;
    }
    const id = window.setTimeout(() => {
      abortDictation();
      toast.warning("Ostatnie zdanie mogło się nie zapisać", { id: "dictation-cut", description: "Rozpoznawanie mowy nie odpowiedziało na czas. Sprawdź wpis.", duration: 10_000 });
    }, DICTATION_WAIT_MS);
    return () => window.clearTimeout(id);
  }, [finishing, dictating, abortDictation, submitLatest]);

  function submitOnce() {
    // B3.1: trwająca próba nie przechodzi do wpisu w połowie. W edycji najpierw wynik albo przerwanie, a z nowego
    // wpisu próba odchodzi na bok i biegnie dalej (krok 1.7).
    const own = (isEdit ? getJournalEditForm() : getJournalDraft())?.test;
    const live = own && isRunning(own) ? own : null;
    if (isEdit && live) {
      toast.error("Próba szczelności trwa", { description: "Zakończ ją w Minutniku (wpisz ciśnienie końcowe) albo ją przerwij, potem zapisz wpis." });
      return;
    }
    commitSite();
    if (isEdit) { saveEdit(); return; }
    const wasDone = topic && columnOf(getStudy(), topic) === "done";
    // Na świeżo: `commitSite` mógł przed chwilą zmienić budowę, a z nią wyczyścić etap i punkt.
    const fresh = getJournalDraft();
    const entrySite = draftSiteName(fresh, getStudy().site, dir);
    const entry = addJournalEntry({ site: entrySite, kind, topic: topic || null, text, checked: [...new Set(form.checked)], images, captions: form.captions, drawnFrom: form.drawnFrom, recordings: form.recordings, at, test: live ? null : form.test, fittings: form.fittings, pipes: form.pipes, supply, stage: fresh.stage, geo: form.geo ?? null, level: form.level, barcode: form.barcode, summary: form.summary, dimensions: form.dimensions, ...(fresh.point ? { point: fresh.point } : {}) });
    // Sama próba odchodzi na kartę. Z wybranym rodzajem, datą albo miejscem szkic zostaje i prosi o treść.
    if (!entry && live && parkBareDraftTest(entrySite, siteIdOf(entrySite))) {
      closeJournalSheet();
      toast("Próba trwa dalej", { description: "Wynik wpiszesz z karty próby u góry Pracy." });
      return;
    }
    if (entry && live) parkTest({ test: live, site: entrySite, siteId: entry.siteId ?? siteIdOf(entrySite), topic, entryId: entry.id });
    if (!entry) {
      haptic("warn");
      setEmptyAttempt(true);
      textRef.current?.focus();
      return;
    }
    markFreshEntry(entry.id);
    rememberSupply();
    haptic("success");
    clearJournalDraft();
    closeJournalSheet();
    const message = live ? "Zapisano wpis, próba trwa dalej" : newEntryMessage(kind, !!wasDone);
    // Nowa budowa ma kartę dopiero po zapisie — lokalizację budowy proponujemy w toaście, jawnie.
    const savedGeo = form.geo ?? null;
    const siteForGeo = entry.siteId;
    if (savedGeo && siteForGeo && shouldOfferSiteGeo(savedGeo, siteForGeo, !!siteCard?.geo)) {
      toast.success(message, {
        action: { label: "Zapisz lokalizację budowy", onClick: () => { setSiteGeo(siteForGeo, savedGeo); toast.success(`Zapisano lokalizację budowy „${entry.site}”`); } },
      });
    } else {
      // Q3 planu „Praca w pracy”: zdjęcie do właśnie zapisanego wpisu bez szukania go na osi — otwiera jego edycję.
      toast.success(message, { action: { label: "Dodaj zdjęcie", onClick: () => openJournalEdit(entry) } });
    }
  }

  function saveEdit() {
    const f = getJournalEditForm();
    if (!f) return;
    const prev = journal.find((e) => e.id === f.id);
    const demotes = editDemotesTopic({ kind: f.kind, topic: f.topic }, prev, !!f.topic && columnOf(getStudy(), f.topic) === "done");
    const saved = updateJournalEntry(f.id, {
      base: getJournalEditBase() ?? undefined,
      kind: f.kind, topic: f.topic || null, text: f.text, checked: f.checked, images: f.images, captions: f.captions, drawnFrom: f.drawnFrom, recordings: f.recordings, at: f.at, site: editSiteName(f), resolved: f.resolved, test: f.test, fittings: f.fittings, pipes: f.pipes, supply, stage: f.stage, geo: f.geo ?? null, level: f.level, barcode: f.barcode, summary: f.summary, dimensions: f.dimensions,
    });
    if (!saved) {
      haptic("warn");
      toast("Wpis nie może być pusty — opisz, co się dzieje, albo usuń wpis");
      textRef.current?.focus();
      return;
    }
    haptic("success");
    discardJournalEdit(f.id);
    closeJournalSheet();
    if (prev?.testSignature && !saved.testSignature) {
      toastWithUndo("Zapisano zmiany. Podpis protokołu próby zdjęty", () => revertJournalEntry(prev), {
        description: "Klient podpisał inne wartości — poproś o podpis jeszcze raz.", duration: 10_000,
      });
    } else if (prev?.workAccepted && !saved.workAccepted) {
      toastWithUndo("Zapisano zmiany. Zgoda klienta zdjęta", () => revertJournalEntry(prev), {
        description: "Klient zgodził się na inną treść albo kwotę — zapytaj jeszcze raz.", duration: 10_000,
      });
    } else toast.success(editSavedMessage(demotes));
  }

  function remove() {
    if (!editing) return;
    const entry = trashJournalEntry(editing);
    discardJournalEdit(editing);
    closeJournalSheet();
    if (entry) toastWithUndo("Usunięto wpis", () => undoTrashEntry(entry), { description: TRASHED_HINT, id: "journal-removed", rows: [entry.id] });
  }

  /** Zamknięcie bez zapisu: szkic i zmiany zostają, a przy edycji dymek mówi, że wpis jeszcze ich nie ma. */
  function dismiss() {
    const waiting = editing && getEditDraft(editing) ? editedEntry : undefined;
    setFinishing(false);
    // Sama trwająca próba nie zajmuje szkicu: następny „+ Wpis” zaczyna się od pustego.
    if (!editing) parkBareDraftTest(site, siteIdOf(site));
    closeJournalSheet();
    if (waiting) toast("Zmiany wpisu nie są zapisane", { id: "journal-edit-kept", action: { label: "Dokończ", onClick: () => openJournalEdit(waiting) } });
  }

  function discardChanges() {
    if (!editing) return;
    const kept = getEditDraft(editing);
    discardJournalEdit(editing);
    closeJournalSheet();
    if (kept) toastWithUndo("Odrzucono zmiany wpisu", () => putEditDraft(kept));
  }

  const entryForm = { form, getForm, patch };

  return (
    <TradeContext value={trade}>
    <Sheet open={open} onOpenChange={(o) => { if (!o) dismiss(); }}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn("flex flex-col gap-0 overflow-hidden p-0", isMobile ? "max-h-sheet rounded-t-3xl pb-0" : "w-full sm:max-w-md")}
        data-testid="journal-entry-sheet"
        onOpenAutoFocus={(e) => { e.preventDefault(); titleRef.current?.focus(); }}
        // Q3.6: wklejony zrzut ekranu albo skopiowane zdjęcie trafia do zdjęć wpisu, nie do pola tekstu.
        onPaste={(e) => {
          const images = pastedImageFiles(e.clipboardData);
          if (images.length === 0) return;
          e.preventDefault();
          void photos.addPhotos(images);
        }}
      >
        <SheetHeader className="shrink-0 px-5 pb-2 pt-5 text-left">
          <SheetTitle ref={titleRef} tabIndex={-1} className="outline-hidden">{isEdit ? "Edytuj wpis" : "Wpis z budowy"}</SheetTitle>
          <SheetDescription className="sr-only">
            {isEdit ? "Popraw rodzaj, opis, zdjęcia, temat albo datę wpisu." : "Rodzaj, opis, zdjęcia i temat z materiału. Szkic zostaje po zamknięciu."}
          </SheetDescription>
          {isEdit && editing && <div className="pt-1"><PinsOnPlan entryId={editing} /></div>}
          {isEdit && restored && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
              <p>Niezapisane zmiany</p>
              <Button type="button" variant="ghost" size="sm" onClick={discardChanges} className="-mx-3 coarse:h-11">Odrzuć zmiany</Button>
            </div>
          )}
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pb-4">
          {!isEdit && studySite && siteKey(site) !== siteKey(studySite) && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground" data-testid="draft-site-note">
              <p>Niedokończony wpis z budowy {site}. Zapisz go albo przenieś.</p>
              <Button type="button" variant="ghost" size="sm" onClick={() => pickSite(studySite)} className="-mx-3 coarse:h-11">Przenieś na {studySite}</Button>
            </div>
          )}
          <EntryWhereWhen
            site={site}
            editingSite={siteEditor.editingSite}
            siteText={siteEditor.siteText}
            onSiteText={siteEditor.onSiteText}
            onOpenSiteEditor={siteEditor.openSiteEditor}
            onCommitSite={commitSite}
            siteChips={siteChips}
            geo={geo}
            onClearGeo={() => patch({ geo: null })}
            locating={locating}
            onLocate={locate}
            nearbyName={nearby?.name ?? null}
            onPickSite={pickSite}
            saveSiteGeoFor={siteCard && !siteCard.geo ? siteCard.id : null}
            onSaveSiteGeo={() => { if (!siteCard || !geo) return; setSiteGeo(siteCard.id, geo); haptic("success"); toast.success(`Zapisano lokalizację budowy „${siteCard.name}”`); }}
            editingWhen={editingWhen}
            onEditingWhen={setEditingWhen}
            at={at}
            onAt={setAt}
          />

          <ToggleGroup
            variant="plain"
            aria-label="Rodzaj wpisu"
            value={kind}
            onValueChange={(v) => { haptic("selection"); patch({ kind: v as JournalKind }); }}
            className="grid grid-cols-3 gap-2"
          >
            {(Object.keys(KIND_LABEL) as JournalKind[]).map((k) => (
              <ToggleGroupItem
                key={k}
                value={k}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 rounded-card border-2 py-2.5 text-sm transition-colors duration-fast coarse:min-h-16",
                  kind === k ? cn(KIND_ON[k], "font-semibold text-foreground") : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                <KindIcon kind={k} className="size-5" />
                {KIND_LABEL[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <EntryStageSection
            entryStage={entryStage}
            text={text}
            onText={setText}
            isEdit={isEdit}
            kind={kind}
            nextStages={nextStages}
            onMarkStage={markStage}
            siteCard={siteCard ?? null}
            onStage={(id) => patch({ stage: id })}
          />

          {isEdit && kind === "problem" && (
            <label className={cn(cardVariant(), "flex items-center gap-2.5 px-3 py-2.5 text-sm coarse:min-h-12")}>
              <Checkbox
                checked={editForm.resolved !== null}
                onCheckedChange={(on) => patchJournalEditForm({ resolved: on === true ? editForm.resolved ?? Date.now() : null })}
              />
              Problem rozwiązany
            </label>
          )}

          <EntryTextField
            textRef={textRef}
            text={text}
            onText={(t) => { setText(t); setEmptyAttempt(false); }}
            kind={kind}
            emptyAttempt={emptyAttempt}
            onSubmit={submit}
            dictation={dictation}
            yesterdayText={yesterdayText}
            suggestions={textSuggestions}
          />

          <EntryPhotoSection
            {...entryForm}
            isEdit={isEdit}
            siteId={siteId}
            photos={photos}
            ui={photoUi}
            onTranscript={(t) => setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${t}` : t))}
          />

          <EntryToolsSection
            {...entryForm}
            fittingHistory={fittingHistory}
            pipeHistory={pipeHistory}
            lastMaterial={lastMaterial}
            supply={supply}
            onSupply={(s) => { if (isEdit) patchJournalEditForm({ supply: s }); else setSupplyChoice(s); }}
            showSupply={hasMaterial && van.items.length > 0}
            onPractice={onPractice}
            panels={panels}
            dispatch={dispatchPanels}
          />
        </div>

        {/* Przycisk poza przewijaną treścią: z klawiaturą na ekranie (`resizes-content`) wisi tuż nad nią. */}
        <div className="shrink-0 border-t border-border bg-background px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          {emptyAttempt && (
            <p id="journal-empty-hint" role="alert" className="text-sm text-destructive-ink">
              {`Wpisz, co się dzieje, albo dodaj ${pack.examples.entryParts}.`}
            </p>
          )}
          <div className="flex gap-2">
            {isEdit && (
              <Button type="button" variant="outline" onClick={remove} className="h-12 shrink-0 text-destructive-ink hover:text-destructive-ink">
                <Trash className="mr-1.5 size-4" aria-hidden />Usuń
              </Button>
            )}
            <Button onClick={submit} disabled={processing > 0 || finishing} className="h-12 min-w-0 flex-1 text-base">
              {processing > 0
                ? <><DelayedSpinner active className="mr-1.5 size-4" />Przygotowuję zdjęcia…</>
                : finishing ? "Kończę dyktowanie…"
                : isEdit ? "Zapisz zmiany" : "Zapisz wpis"}
            </Button>
          </div>
          <p className="ui-hint mt-1.5 text-center coarse:hidden">Ctrl+Enter zapisuje {isEdit ? "zmiany" : "wpis"}</p>
        </div>
      </SheetContent>
    </Sheet>
    </TradeContext>
  );
}

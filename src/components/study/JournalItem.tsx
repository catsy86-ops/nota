import { timeHm } from "@/lib/dateFormat";
import { formatIn } from "@/lib/format/money";
import { contextMenuTrigger } from "@/hooks/useContextMenu";
import { lazy, memo, Suspense, useEffect, useRef, useState } from "react";
import { Check, CircleCheck, CloudSun, Cylinder, Flag, Gauge, MapPin, Mic, Package, Play, Ruler, Wrench } from "lucide-react";
import { fittingsLine } from "@/lib/study/fittings";
import { pipesLine } from "@/lib/study/pipes";
import { isFreshEntry } from "@/lib/study/entrySheet";
import { requestCustomPrefill } from "@/lib/study/customPrefill";
import { CHIP_ACCENT } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { lightRows } from "@/lib/litRows";
import { readingsLine, TEST_INK, testLine, testVerdict } from "@/lib/study/pressureTest";
import { slopeLabel } from "@/lib/study/slope";
import { mapsUrl } from "@/lib/study/geo";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { NoteImage } from "@/components/NoteImage";
import { haptic } from "@/lib/haptics";
import { topicTitle } from "@/lib/study/content";
import { JOURNAL_SOLUTION_MAX, reopenProblem, setProblemResolved, setProblemSolution, type JournalEntry } from "@/lib/study/store";
import { entryHeadline, KIND_LABEL, sameJournalEntry } from "@/lib/study/journalView";
import { KindIcon } from "./JournalEntrySheet";
import { JournalItemMenu } from "./JournalItemMenu";
import { EntryVersions } from "./EntryVersions";
import { weatherLabel } from "@/lib/study/weather";
import { otherAuthor, useAuthor } from "@/lib/study/companyPrefs";
import { tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";

const AudioPreview = lazy(() => import("@/components/VoiceAttachmentParts").then((m) => ({ default: m.AudioPreview })));

interface JournalItemProps {
  entry: JournalEntry;
  /** Punkty listy kontrolnej tematu wpisu — liczone raz w dzienniku, nie w każdym wierszu. */
  total: number;
  /** Nazwa etapu, do którego przypięto wpis (`entry.stage`); `null` = bez etapu albo etap usunięty (1.9). */
  stage: string | null;
  /** Branża budowy wpisu — nazwy materiału w nagłówku i tekście do wysłania. */
  trade: TradeId;
  onPractice: (topicId: string) => void;
  onTopic: (topicId: string) => void;
  onZoom: (refs: string[], index: number) => void;
}

/**
 * Wiersz osi dziennika. W `memo` z porównaniem treści wpisu: każda zmiana dokumentu daje nowe obiekty
 * wpisów, a przerysować trzeba tylko te, które naprawdę się zmieniły. Callbacki muszą być stabilne.
 */
export const JournalItem = memo(JournalItemRow, (a, b) =>
  a.total === b.total && a.stage === b.stage && a.trade === b.trade && a.onPractice === b.onPractice && a.onTopic === b.onTopic && a.onZoom === b.onZoom && sameJournalEntry(a.entry, b.entry));

function JournalItemRow({ entry: e, total, stage, trade, onPractice, onTopic, onZoom }: JournalItemProps) {
  const resolved = e.kind === "problem" && e.resolved !== undefined;
  const dimensionCount = Object.values(e.dimensions ?? {}).reduce((n, list) => n + list.length, 0);
  /** Pole „Jak rozwiązane?” otwarte — samo po oznaczeniu problemu jako rozwiązanego, jeśli brak opisu. */
  const [solving, setSolving] = useState(false);
  // Świeżo dodany wpis: podświetlenie przy montażu wiersza (§9 W5), wspólne z „Cofnij” (`lightRows`). Raz — ref przeżywa
  // schowanie zakładki w `<Activity>`, a efekt po powrocie rusza od nowa.
  const [fresh] = useState(() => isFreshEntry(e.id));
  const lit = useRef(false);
  useEffect(() => {
    if (!fresh || lit.current) return;
    lit.current = true;
    lightRows([e.id]);
  }, [fresh, e.id]);
  /** H5.1: „Marek, 9:40” — autor przy wpisach z innego telefonu (pomocnik); swoje bez podpisu. */
  const author = otherAuthor(e.by, useAuthor());

  function toggleResolved() {
    haptic(resolved ? "tap" : "success");
    if (resolved) reopenProblem(e.id);
    else setProblemResolved(e.id, true);
    setSolving(!resolved && !e.solution);
  }

  return (
    // Wpis jak linijka w zeszycie: godzina na marginesie, linia oddziela wpisy zamiast ramki.
    // Q5.3: prawy przycisk na wpisie otwiera to samo menu „⋯” (`JournalItemMenu`).
    <li onContextMenu={contextMenuTrigger(`journal:${e.id}`)} className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-b border-dashed border-border/70 py-3 first:pt-1 last:border-b-0" data-row-id={e.id} data-fresh={fresh || undefined} data-journal-entry={e.kind} data-resolved={resolved || undefined}>
      <time
        dateTime={new Date(e.at).toISOString()}
        className="border-r border-primary/30 pr-2 pt-0.5 text-right font-mono text-xs tabular-nums text-muted-foreground"
      >
        {timeHm(new Date(e.at))}
      </time>
      <div className="flex min-w-0 items-start gap-2.5">
        {resolved ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : <KindIcon kind={e.kind} />}
        <div className="min-w-0 flex-1">
          <p className="whitespace-pre-wrap wrap-break-word text-sm leading-snug">{entryHeadline(e, trade)}</p>
          {e.fittings && e.fittings.length > 0 && (
            <p className="ui-hint mt-1 inline-flex items-start gap-1.5" data-testid="journal-fittings">
              <Package className="mt-px size-3.5 shrink-0" aria-hidden />{fittingsLine(e.fittings)}
            </p>
          )}
          {e.pipes && e.pipes.length > 0 && (
            <p className="ui-hint mt-1 flex items-start gap-1.5" data-testid="journal-pipes">
              <Cylinder className="mt-px size-3.5 shrink-0" aria-hidden />{pipesLine(e.pipes)}
            </p>
          )}
          {e.test && (
            <p className={cn("mt-1 inline-flex items-start gap-1.5 text-xs font-medium", TEST_INK[testVerdict(e.test, e.testSystem) ?? "none"])} data-testid="journal-test">
              <Gauge className="mt-px size-3.5 shrink-0" aria-hidden />{testLine(e.test, e.testSystem)}
            </p>
          )}
          {e.test && readingsLine(e.test) && (
            <p className="ui-hint mt-0.5 pl-5" data-testid="journal-test-readings">Odczyty: {readingsLine(e.test)}</p>
          )}
          {(e.level !== undefined || e.barcode || dimensionCount > 0) && (
            <p className="ui-hint mt-1 flex items-start gap-1.5" data-testid="journal-sensors">
              <Ruler className="mt-px size-3.5 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{[
                e.level !== undefined && `Spadek ${slopeLabel(e.level)}`,
                e.barcode && `Kod: ${e.barcode}`,
                dimensionCount > 0 && `Wymiary na zdjęciach: ${dimensionCount}`,
              ].filter(Boolean).join(" · ")}</span>
            </p>
          )}
          {e.summary && (
            <p className="ui-hint mt-1" data-testid="journal-summary">Streszczenie: {e.summary}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {/* Autor przy rodzaju, nie na marginesie godziny: margines ma 3,25 rem i obcinał „pomocnik” do „pomoc…”. */}
            <span>
              {resolved ? "Problem rozwiązany" : e.decidedBy ? "Decyzja" : e.extraWork ? "Roboty dodatkowe" : KIND_LABEL[e.kind]}
              {author && <> · <span data-testid="entry-by">{author}</span></>}
            </span>
            {/* P2.2 / P2.1: decyzja inwestora i roboty dodatkowe wyróżnione na osi jak pieczątka. */}
            {e.decidedBy && <span className="stamp-tag text-primary-ink" data-testid="journal-decision">DECYZJA · {e.decidedBy}</span>}
            {e.extraWork && (
              <span className={cn("stamp-tag", e.workAccepted ? "text-success-ink" : "text-warning-ink")} data-testid="journal-extra-work">
                {e.workAmount !== undefined ? formatIn(e.workCurrency, e.workAmount) : "WG STAWKI"} · {e.workAccepted ? (e.workAcceptVia === "sms" ? "ZGODA SMS" : "PODPISANE") : "CZEKA NA ZGODĘ"}
              </span>
            )}
            {/* Pieczątka na osi czasu: problem wciąż otwarty (3.5 § W3 planu Praca 2026-10-24). */}
            {e.kind === "problem" && !resolved && (
              <span className="stamp-tag text-warning-ink" data-testid="journal-open-stamp">OTWARTY</span>
            )}
            {stage && (
              <span className={cn("inline-flex items-center gap-1", CHIP_ACCENT)} data-testid="journal-entry-stage">
                <Flag className="size-3.5" aria-hidden />Etap: {stage}
              </span>
            )}
            {e.geo && (
              // „Tu jestem” — gdzie zapisano wpis; link do map, tylko w aplikacji (raport tego nie zawiera).
              <a href={mapsUrl(e.geo)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline coarse:min-h-11 coarse:items-center" data-testid="journal-entry-geo">
                <MapPin className="size-3.5" aria-hidden />Mapa
              </a>
            )}
            {e.topic && (
              // Pigułka tematu filtruje dziennik po temacie — ćwiczenie jest pod jawnym „Ćwicz teraz”.
              <Button
                type="button"
                onClick={() => onTopic(e.topic!)}
                variant="chip-soft" size="chip"
                title="Pokaż wpisy z tego tematu"
                aria-label={`Pokaż wpisy z tematu: ${topicTitle(e.topic)}`}
              >
                {topicTitle(e.topic)}
              </Button>
            )}
            {e.checked.length > 0 && <span className="tabular-nums">punkty {e.checked.length}/{total}</span>}
            {e.wTemp !== undefined && e.wRain !== undefined && (
              <span className="inline-flex items-center gap-1" data-testid="journal-weather"><CloudSun className="size-3.5" aria-hidden /><span className="sr-only">Pogoda (model Open-Meteo): </span>{weatherLabel({ wTemp: e.wTemp, wRain: e.wRain })}</span>
            )}
            <EntryVersions entryId={e.id} />
          </div>
          {e.kind === "problem" && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={toggleResolved}
                className={cn(
                  "pressable inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs coarse:min-h-11 coarse:px-3.5 coarse:text-sm",
                  resolved ? "border-border text-muted-foreground hover:text-foreground" : "border-warning/60 bg-warning/10 font-medium text-foreground hover:bg-warning/20",
                )}
              >
                <Check className="size-3.5" aria-hidden />
                {resolved ? "Otwórz ponownie" : "Oznacz jako rozwiązany"}
              </button>
              {/* Rozwiązany problem z opisem i sposobem naprawy: szkic własnego pytania (§4.2). */}
              {resolved && e.text.trim() && e.solution?.trim() && (
                <Button
                  type="button"
                  onClick={() => requestCustomPrefill({ topic: e.topic, question: e.text.trim(), correct: e.solution!.trim() })}
                  variant="chip" size="chip" className="text-muted-foreground"
                >
                  Zamień w pytanie
                </Button>
              )}
              {/* Otwarty problem z tematem: od razu runda pytań z tego tematu — teoria tam, gdzie praktyka zawiodła. */}
              {!resolved && e.topic && (
                <Button
                  type="button"
                  onClick={() => onPractice(e.topic!)}
                  aria-label={`Ćwicz teraz: ${topicTitle(e.topic)}`}
                  variant="pill" size="chip" className="font-medium"
                >
                  <Play className="size-3.5" aria-hidden />Ćwicz teraz
                </Button>
              )}
            </div>
          )}
          {resolved && <SolutionLine entry={e} trade={trade} editing={solving} onEditing={setSolving} />}
          {e.recordings && e.recordings.length > 0 && (
            <ul className="mt-2 space-y-2" aria-label="Nagrania wpisu">
              {e.recordings.map((a) => (
                <li key={a.hash} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Mic className="size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{a.name}</span>
                  <Suspense fallback={null}><AudioPreview attachment={a} /></Suspense>
                </li>
              ))}
            </ul>
          )}
          {e.images.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Zdjęcia wpisu">
              {e.images.map((ref, i) => (
                <li key={ref}>
                  <button type="button" onClick={() => onZoom(e.images, i)} aria-label={`Powiększ zdjęcie ${i + 1} z ${e.images.length}`} className="relative block overflow-hidden rounded-field">
                    <NoteImage thumb imageRef={ref} alt="" className="size-16 object-cover" placeholderClassName="size-16" />
                    {/* Numer zdjęcia na miniaturze (§D3): od razu widać, które z kolei jest w galerii. */}
                    {e.images.length > 1 && <span aria-hidden className="absolute bottom-0.5 right-0.5 rounded bg-black/60 px-1 font-mono text-2xs leading-4 text-white tabular-nums">{i + 1}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <JournalItemMenu entry={e} trade={trade} resolved={resolved} onToggleResolved={toggleResolved} />
      </div>
    </li>
  );
}

/**
 * Jak problem rozwiązano — jedno-dwa zdania pod rozwiązanym problemem („wymieniona złączka, dokręcony
 * śrubunek”). Trafia do raportu i do „Moich rozwiązań” przy temacie na tablicy Nauki.
 */
function SolutionLine({ entry: e, trade, editing, onEditing }: { entry: JournalEntry; trade: TradeId; editing: boolean; onEditing: (v: boolean) => void }) {
  const [text, setText] = useState(e.solution ?? "");
  const solutionKey = `${editing}|${e.solution ?? ""}`;
  // Wejście w edycję wstawia zapisane rozwiązanie — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [seenSolutionKey, setSeenSolutionKey] = useState(solutionKey);
  if (seenSolutionKey !== solutionKey) {
    setSeenSolutionKey(solutionKey);
    if (editing) setText(e.solution ?? "");
  }

  if (editing) {
    return (
      <form
        className="mt-2 flex flex-wrap gap-2"
        aria-label="Jak rozwiązane"
        onSubmit={(ev) => { ev.preventDefault(); setProblemSolution(e.id, text); haptic("success"); onEditing(false); }}
      >
        <input
          autoFocus
          value={text}
          onChange={(ev) => setText(ev.target.value)}
          maxLength={JOURNAL_SOLUTION_MAX}
          placeholder={`Jak rozwiązane? np. ${tradePack(trade).examples.problemSolution}`}
          aria-label="Jak rozwiązane?"
          className="h-9 min-w-0 flex-1 basis-56 rounded-field border border-input bg-background px-2.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
        />
        <Button type="submit" size="sm" className="coarse:h-11">Zapisz</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => onEditing(false)} className="coarse:h-11">Pomiń</Button>
      </form>
    );
  }
  if (e.solution) {
    return (
      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-foreground/80" data-testid="journal-solution">
        <Wrench className="mt-px size-3.5 shrink-0 text-success-ink" aria-hidden />
        <span className="min-w-0"><span className="font-medium">Rozwiązanie:</span> {e.solution}</span>
        <LinkButton onClick={() => onEditing(true)} className="shrink-0 text-muted-foreground underline-offset-2 hover:text-foreground">Zmień</LinkButton>
      </p>
    );
  }
  return (
    <Button
      type="button"
      onClick={() => onEditing(true)}
      variant="chip-add" size="chip" className="mt-1.5"
    >
      <Wrench className="size-3.5" aria-hidden />Jak rozwiązane?
    </Button>
  );
}

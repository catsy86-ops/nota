import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/motion";
import { rememberSection, startSection, visibleSections, type CardSection } from "@/lib/study/cardSection";
import { canViewTransition, withViewTransition } from "@/lib/viewTransition";
import { useTrackUse } from "@/lib/study/usage";
import type { Handover } from "@/lib/study/handover";

/** Okna nad kartą budowy otwierane przyciskiem (tak/nie). */
export type SiteCardWindow = "hours" | "sign" | "send" | "pattern" | "diary" | "handover";

const CLOSED: Record<SiteCardWindow, boolean> = { hours: false, sign: false, send: false, pattern: false, diary: false, handover: false };

/**
 * Stan okien nad kartą budowy (P2.3), wydzielony z `SiteCardDialog` jak akcje w `useSiteCardActions`:
 * godziny, podpis, paczka, wzorzec, dziennik budowy, protokół w druku i zakres odbioru częściowego.
 */
export function useSiteCardWindows() {
  const [open, setOpen] = useState(CLOSED);
  const show = (w: SiteCardWindow) => {
    // Okno dziennika składa cały dziennik budowy (`buildSiteDiary`) — montowane dopiero przy pierwszym otwarciu (karta −~70 ms przy 3000 wpisów).
    if (w === "diary") setDiaryMounted(true);
    setOpen((o) => ({ ...o, [w]: true }));
  };
  /** Do `onOpenChange` okna. */
  const toggler = (w: SiteCardWindow) => (v: boolean) => setOpen((o) => (o[w] === v ? o : { ...o, [w]: v }));
  const [diaryMounted, setDiaryMounted] = useState(false);
  /** Protokół odbioru w trakcie drukowania; `null` = nie drukujemy. */
  const [handover, setHandover] = useState<Handover | null>(null);
  const endHandover = useCallback(() => setHandover(null), []);
  /** P3.4 Odbiór częściowy: wybrane pomieszczenia (id); pusty = cała budowa. */
  const [scope, setScope] = useState<string[]>([]);

  useTrackUse("paczka-budowy", open.send);
  useTrackUse("podpis-klienta", open.sign);

  return { open, show, toggler, diaryMounted, handover, setHandover, endHandover, scope, setScope };
}

/**
 * B2.2: segment karty — pięć segmentów zamiast kilkunastu paneli pod sobą; start tam, gdzie skończyłeś
 * (`cardSection.ts`). Inna karta zaczyna od zapamiętanego segmentu.
 */
export function useCardSection(siteId: string | undefined, isJob: boolean) {
  const sections = useMemo(() => visibleSections(isJob), [isJob]);
  const [section, setSection] = useState<CardSection>("dzis");
  // Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [sectionFor, setSectionFor] = useState<string | undefined>(undefined);
  if (sectionFor !== siteId) {
    setSectionFor(siteId);
    if (siteId) setSection(startSection(siteId, sections));
  }
  const pickSection = (sec: CardSection) => {
    if (canViewTransition() && !prefersReducedMotion()) {
      withViewTransition(() => { setSection(sec); if (siteId) rememberSection(siteId, sec); });
    } else {
      setSection(sec);
      if (siteId) rememberSection(siteId, sec);
    }
  };
  /** „Brak” z paska kciuka: segment Materiał i fokus w polu „Czego brakuje” (klawiatura od razu). */
  // Fokus idzie po przełączeniu segmentu (w efekcie), bo przejście widoku podmienia segment dopiero w następnej klatce (audyt UI #13).
  const focusShortage = useRef(false);
  const addShortageHere = () => {
    focusShortage.current = true;
    pickSection("material");
  };
  useEffect(() => {
    if (section !== "material" || !focusShortage.current) return;
    focusShortage.current = false;
    document.querySelector<HTMLInputElement>('[data-testid="site-card"] [data-testid="site-shortages"] input')?.focus();
  }, [section]);
  // Segment, którego już nie ma (np. zlecenie zniknęło po synchronizacji), nie zostawia pustej karty (audyt UI #28).
  if (!sections.includes(section)) setSection(sections[0]);
  return { sections, section, pickSection, addShortageHere };
}

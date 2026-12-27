import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTrackUse } from "@/lib/study/usage";
import { consumeJournalReportRequest, useJournalReportRequest, type JournalReportRequest } from "@/lib/study/reportLink";
import type { SitePackage } from "@/lib/study/sitePackage";

/** Okna dziennika otwierane przyciskiem (tak/nie) — narzędzia z arkusza „Narzędzia” i nowa budowa. */
export type JournalDialog =
  | "tools" | "startDay" | "endDay" | "photoDay" | "mileage" | "van" | "wholesale" | "jobs" | "invoices" | "accountant" | "trash" | "newSite";

export interface SiteCardHandle { set: (siteId: string | null) => void }
export type SiteCardRef = RefObject<SiteCardHandle | null>;

const CLOSED: Record<JournalDialog, boolean> = {
  tools: false, startDay: false, endDay: false, photoDay: false, mileage: false,
  van: false, wholesale: false, jobs: false, invoices: false, accountant: false, trash: false, newSite: false,
};

/**
 * Stan okien Dziennika (P2.3), wydzielony z `StudyJournal` jak akcje karty w `useSiteCardActions`:
 * okna tak/nie w jednej mapie, raport z budową i prośbą z przypomnienia, karta budowy, godziny dnia,
 * paczka budowy do wczytania. Okna mogą leżeć jedno na drugim („Koniec dnia” → „Do hurtowni”),
 * więc to mapa, a nie jedno „otwarte okno”.
 */
export function useJournalDialogs() {
  const [open, setOpen] = useState(CLOSED);
  const show = useCallback((d: JournalDialog) => setOpen((o) => ({ ...o, [d]: true })), []);
  const setDialog = useCallback((d: JournalDialog, v: boolean) => setOpen((o) => (o[d] === v ? o : { ...o, [d]: v })), []);
  /** Do `onOpenChange` okna — stabilny dla danej nazwy w obrębie renderu. */
  const toggler = (d: JournalDialog) => (v: boolean) => setDialog(d, v);

  /** „Nowe zlecenie” z listy zleceń otwiera okno nowej budowy od razu jako fuchę (H3.4). */
  const [newSiteJob, setNewSiteJob] = useState(false);
  const openNewSite = (job: boolean) => { setNewSiteJob(job); show("newSite"); };

  const [report, setReport] = useState<{ open: boolean; site: string | null; request: JournalReportRequest | null }>({ open: false, site: null, request: null });
  /** Raport budowy `site` (`null` = z filtra albo ostatnia); `request` — zakres z przypomnienia albo „Końca dnia”. */
  const openReport = useCallback((site: string | null = null, request: JournalReportRequest | null = null) => setReport({ open: true, site, request }), []);
  const setReportOpen = (v: boolean) => setReport((r) => ({ ...r, open: v }));
  // Przypomnienie o raporcie (dnia albo tygodnia): okno raportu z zakresem z prośby — jedna budowa albo
  // wszystkie, dzień ostatniego wpisu albo 7 dni. Zwykłe otwarcie raportu czyści prośbę (`null`).
  const reportRequested = useJournalReportRequest();
  useEffect(() => {
    if (!reportRequested) return;
    const req = consumeJournalReportRequest();
    if (!req) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z innego modułu albo z adresu (zewnętrzne źródło), zużywane raz
    if (req.endDay) { show("endDay"); return; }
    openReport(null, req);
  }, [reportRequested, show, openReport]);

  const cardRef = useRef<SiteCardHandle | null>(null);
  /** Otwiera kartę budowy albo ją zamyka (`null`). Stan trzyma `SiteCardHost`, więc oś dziennika się nie przerysowuje (5.1). */
  const setCard = useCallback((id: string | null) => cardRef.current?.set(id), []);
  /** Dzień w oknie „Godziny na budowach”. */
  const [hoursDay, setHoursDay] = useState<{ key: string; label: string } | null>(null);
  const [sitePackage, setSitePackage] = useState<SitePackage | null>(null);

  useTrackUse("zamowienie-hurtownia", open.wholesale);
  useTrackUse("auto", open.van);
  useTrackUse("zdjecia-z-dnia", open.photoDay);
  useTrackUse("zlecenia", open.jobs);
  useTrackUse("raport", report.open);

  return {
    open, show, toggler, newSiteJob, openNewSite,
    report, openReport, setReportOpen,
    cardRef, setCard, hoursDay, setHoursDay, sitePackage, setSitePackage,
  };
}

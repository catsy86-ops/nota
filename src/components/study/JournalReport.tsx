import { shareOrCopy } from "@/lib/shareOrCopy";
import { useEffect, useMemo, useState } from "react";
import { Copy, Ellipsis, FileDown, FilePlusCorner, MessageCircle, Printer, Share2, UserPen, Users } from "lucide-react";
import { ensureCompany } from "@/lib/study/company";
import type { PdfPhoto } from "@/lib/study/pdfWriter";
import { Select } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { useShifts } from "@/lib/shifts";
import { stripImageMetadata } from "@/lib/imageMetadata";
import { imageStore } from "@/lib/imageStore";
import { yjsStore } from "@/lib/yjsStore";
import { topicTitle } from "@/lib/study/content";
import { type JournalEntry, type SiteInfo, useStudySlice } from "@/lib/study/store";
import { whatsappUrl } from "@/lib/study/boss";
import { entrySiteId } from "@/lib/study/sites";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { reportGeoStore } from "@/lib/study/reportPrefs";
import { Checkbox } from "@/components/ui/checkbox";
import { buildJournalReport, dayKeyOf, reportText, reportTitle, reportWhatsApp } from "@/lib/study/report";
import { presetOf, presetRange, REPORT_PRESETS } from "@/lib/study/reportPresets";
import type { JournalReportRequest } from "@/lib/study/reportLink";
import { reportToNote } from "@/lib/study/toNote";
import { RecipientsForm } from "./RecipientsForm";
import { useJobs } from "@/lib/study/jobsStore";
import { ReportPaper, ReportPrint } from "./ReportPaper";
import { DocLangPicker } from "./DocLangPicker";
import { docLangOf, type DocLang } from "@/lib/study/docLang";
import { docWordsIn } from "@/lib/study/docWordsIn";
import { setSiteDocLang } from "@/lib/study/siteActions";
import { pdfFailed } from "@/lib/study/pdfOffline";

/** Ile zdjęć dołączać do „Udostępnij” — komunikatory i tak tną więcej. */
const SHARE_MAX_FILES = 10;

const fieldClass =
  "h-9 min-w-0 w-full rounded-control border border-input bg-background px-2 text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:h-11 md:text-sm";

/**
 * Raport z dziennika: budowa i okres → podgląd jak kartka z zeszytu, a z niego tekst do
 * udostępnienia (z zdjęciami, gdy telefon pozwala), notatka z etykietą „budowa” i wydruk
 * (PDF przez „Zapisz jako PDF” w oknie drukowania). Godziny pracy z Grafiku.
 */
export function JournalReportDialog(props: JournalReportProps) {
  // 5.4: zamknięty raport nie liczy się od nowa przy każdej zmianie dziennika i Grafiku.
  if (!props.open) return <Dialog open={false} onOpenChange={props.onOpenChange} />;
  const { open: _open, ...rest } = props;
  return <JournalReportBody {...rest} />;
}

interface JournalReportProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  journal: readonly JournalEntry[];
  /** Budowy od ostatnio używanej (`siteDirectory`). */
  sites: SiteInfo[];
  /** Id budowy na start; `null` = ostatnia. */
  initialSite: string | null;
  /** Otwarcie z przypomnienia: wszystkie budowy i/lub 7 dni zamiast dnia ostatniego wpisu. */
  initialRequest?: JournalReportRequest | null;
}

/** Montuje się przy każdym otwarciu, więc stan startowy jest zawsze świeży. */
function JournalReportBody({ onOpenChange, journal, sites, initialSite, initialRequest = null }: Omit<JournalReportProps, "open">) {
  const shifts = useShifts();
  const boss = useStudySlice((s) => s.boss);
  const group = useStudySlice((s) => s.group);
  const [bossEdit, setBossEdit] = useState(false);
  // Budowa z filtra albo ostatnia.
  const [site, setSite] = useState<string | null>(() => (initialRequest?.allSites ? null : initialSite ?? sites.find((x) => x.count > 0)?.id ?? null));
  /** H3.6: „Wszystkie moje zlecenia” zamiast budów szefa (gdy `site` = null). */
  const [allJobs, setAllJobs] = useState(false);
  const jobs = useJobs();
  const card = site ? sites.find((x) => x.id === site) ?? null : null;
  const [range, setRange] = useState<[string, string]>(() => {
    if (initialRequest?.range === "week") return presetRange("week", dayKeyOf(Date.now()));
    // Dzień ostatniego wpisu tej budowy.
    const last = journal.filter((e) => site === null || entrySiteId(e) === site).reduce((m, e) => Math.max(m, e.at), 0);
    const day = dayKeyOf(last || Date.now());
    return [day, day];
  });
  const [printing, setPrinting] = useState(false);
  const [custom, setCustom] = useState(false);
  const today = dayKeyOf(Date.now());
  const hasUnsited = journal.some((e) => !e.site.trim());

  // H3.6: „Wszystkie budowy” to budowy szefa — raport do szefa nigdy nie pokazuje fuch; „Moje zlecenia” odwrotnie.
  // Odfiltrowany dziennik dzieli też godziny dnia z Grafiku tylko między budowy z danej grupy.
  const ownReport = allJobs || (site !== null && jobs.has(site));
  const scoped = useMemo(() => {
    if (site !== null || jobs.size === 0) return journal;
    return journal.filter((e) => jobs.has(entrySiteId(e)) === allJobs);
  }, [journal, site, jobs, allJobs]);
  // Karty budów — podział godzin dnia (`siteHours.ts`) i plan dnia. Ten sam podział co w dzienniku: godziny i odhaczony
  // plan są w karcie, więc bez niego fucha trafiała do raportu szefa mimo odfiltrowanych wpisów.
  const cards = useMemo(() => {
    const shown = site !== null || jobs.size === 0 ? sites : sites.filter((x) => jobs.has(x.id) === allJobs);
    return Object.fromEntries(shown.map((x) => [x.id, x]));
  }, [sites, site, jobs, allJobs]);
  const withGeo = reportGeoStore.use();
  const defTrade = useTradePrefs().def;
  const report = useMemo(
    () => buildJournalReport(scoped, { siteId: site, siteCard: card, sites: cards, ...(allJobs ? { whole: { journal, sites: Object.fromEntries(sites.map((x) => [x.id, x])) } } : {}), from: range[0], to: range[1], shifts, topicTitle, geo: withGeo, defTrade }),
    [scoped, site, card, cards, allJobs, journal, sites, range, shifts, withGeo, defTrade],
  );
  /** Przełącznik ma sens tylko wtedy, gdy któryś wpis z tego zakresu ma lokalizację. */
  const hasGeo = useMemo(() => {
    const ids = new Set(report.days.flatMap((d) => d.entries.map((r) => r.entry.id)));
    return scoped.some((e) => e.geo && ids.has(e.id));
  }, [report, scoped]);
  // Raport budowy bierze język z jej karty (wspólny z protokołem i wyceną); zbiorczy ma własny, tylko w tym oknie.
  const [allLang, setAllLang] = useState<DocLang>("pl");
  const lang = card ? docLangOf(card) : allLang;
  const { words, title, untranslated } = useMemo(() => {
    const left = new Set<string>();
    const words = docWordsIn(lang, left);
    reportText(report, words);
    return { words, title: reportTitle(report, words), untranslated: [...left] };
  }, [report, lang]);
  const preset = presetOf(range[0], range[1], today);
  const showDates = custom || preset === "custom";

  // Zdjęcia do „Udostępnij” wczytane z góry: po kliknięciu przeglądarka daje kilka sekund
  // na `navigator.share`, a wczytanie bajtów z IndexedDB mogłoby je zjeść.
  const files = useShareFiles(report.images, title);

  async function share() {
    const text = reportText(report, words);
    const withFiles = files.length > 0 && navigator.canShare?.({ files, text });
    try {
      await navigator.share(withFiles ? { title, text, files } : { title, text });
      haptic("success");
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") await copy();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(reportText(report, words));
      haptic("success");
      toast.success("Skopiowano raport");
    } catch {
      toast.error("Nie udało się skopiować — zaznacz tekst w podglądzie");
    }
  }

  /** P2.5: raport jako plik PDF (ta sama treść co tekst), zdjęcia z magazynu z podpisami; udostępnia albo pobiera. */
  async function pdf() {
    try {
      const company = await ensureCompany();
      if (company === null) return;
      // Generator PDF leniwie: rzadko używany, poza precache (jak sam jsPDF).
      const [{ buildReportPdf, REPORT_PDF_PHOTOS_MAX, reportPdfName }, { blobToDataUrl, sharePdf, skippedPhotosNote }, { PDF_PHOTO_SIDE, photoForPdf }] = await Promise.all([import("@/lib/study/reportPdf"), import("@/lib/study/pdfWriter"), import("@/lib/study/photoShrink")]);
      const photos: PdfPhoto[] = [];
      let missing = 0;
      for (const ref of report.images.slice(0, REPORT_PDF_PHOTOS_MAX)) {
        const rec = await imageStore.get(ref);
        if (!rec) { missing++; continue; }
        photos.push({ dataUrl: await blobToDataUrl(await photoForPdf(rec, PDF_PHOTO_SIDE.photo)), caption: report.captions[ref] ?? "" });
      }
      const blob = await buildReportPdf(report, { company, photos, words });
      const outcome = await sharePdf(blob, reportPdfName(report, words));
      const skipped = skippedPhotosNote(missing, Math.max(0, report.images.length - REPORT_PDF_PHOTOS_MAX));
      if (outcome === "downloaded") toast.success("Zapisano raport PDF", skipped ? { description: skipped } : undefined);
      else if (skipped) toast.warning(skipped);
    } catch {
      pdfFailed("Nie udało się przygotować PDF raportu");
    }
  }

  /** Czat WhatsApp z szefem i gotowym tekstem — wysyła użytkownik w komunikatorze. */
  function sendToBoss() {
    if (!boss) { setBossEdit(true); return; }
    window.open(whatsappUrl(boss.phone, reportWhatsApp(report, words)), "_blank", "noopener,noreferrer");
    haptic("success");
    toast.success(`Otwieram WhatsApp — ${boss.name || "szef"}`, {
      description: report.images.length > 0 ? "Zdjęcia dołączysz w czacie albo przez „Udostępnij”." : undefined,
    });
  }

  /**
   * Do grupy: systemowe „Udostępnij” z tekstem i zdjęciami — w WhatsApp wybierasz grupę
   * (`wa.me` nie otwiera grup z gotowym tekstem). Bez udostępniania: tekst do schowka
   * i otwarcie grupy z linku zaproszenia — wklejasz w czacie.
   */
  async function sendToGroup() {
    if (!group) { setBossEdit(true); return; }
    const text = reportWhatsApp(report, words);
    const outcome = await shareOrCopy({ text, files });
    if (outcome === "shared") { haptic("success"); return; }
    if (outcome === "cancelled") return;
    if (outcome === "failed") { toast.error("Nie udało się skopiować — zaznacz tekst w podglądzie"); return; }
    haptic("success");
    if (group.link) window.open(group.link, "_blank", "noopener,noreferrer");
    toast.success(`Skopiowano raport — wklej w grupie „${group.name}”`);
  }

  function toNote() {
    const note = reportToNote(report);
    yjsStore.upsertNote(note);
    haptic("success");
    toast.success(`Dodano notatkę „${note.title}”`);
  }

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const empty = report.days.length === 0 && report.shortages.length === 0;

  return (
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <ResponsiveDialogContent className="max-h-sheet gap-0 overflow-y-auto p-0 phone:pb-0 sm:max-w-2xl" data-testid="journal-report">
          <div className="space-y-3 border-b border-border px-5 pb-4 pt-5 sm:px-6">
            <div className="pr-8">
              <DialogTitle>Raport z budowy</DialogTitle>
              <DialogDescription>Godziny pracy z Grafiku. PDF: „Drukuj”, potem „Zapisz jako PDF”.</DialogDescription>
            </div>
            <label className="block">
              <span className="sr-only">Budowa</span>
              <Select
                aria-label="Budowa raportu"
                value={allJobs ? "jobs" : site === null ? "all" : `s:${site}`}
                onChange={(ev) => {
                  const v = ev.target.value;
                  setAllJobs(v === "jobs");
                  setSite(v === "all" || v === "jobs" ? null : v.slice(2));
                }}
                size="sm" className="w-full"
              >
                <option value="all">{jobs.size > 0 ? "Wszystkie budowy szefa" : "Wszystkie budowy"}</option>
                {jobs.size > 0 && <option value="jobs">Wszystkie moje zlecenia</option>}
                {sites.filter((s) => (s.count > 0 || s.id === site) && !jobs.has(s.id)).map((s) => (
                  <option key={s.id} value={`s:${s.id}`}>{s.archived !== undefined ? `${s.name} (archiwum)` : s.name}</option>
                ))}
                {hasUnsited && <option value="s:">Bez budowy</option>}
                {jobs.size > 0 && (
                  <optgroup label="Zlecenia własne">
                    {sites.filter((s) => (s.count > 0 || s.id === site) && jobs.has(s.id)).map((s) => (
                      <option key={s.id} value={`s:${s.id}`}>{s.archived !== undefined ? `${s.name} (archiwum)` : s.name}</option>
                    ))}
                  </optgroup>
                )}
              </Select>
            </label>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto scroll-fade-x px-1 pb-0.5 scrollbar-none" role="group" aria-label="Okres raportu">
              {REPORT_PRESETS.map((p) => {
                const on = p.value === "custom" ? showDates : !custom && preset === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      if (p.value === "custom") { setCustom(true); return; }
                      setCustom(false);
                      setRange(presetRange(p.value, today));
                    }}
                    className={cn(
                      "pressable shrink-0 rounded-full border px-3 py-1 text-xs coarse:min-h-11 coarse:px-4 coarse:text-sm",
                      on ? "border-primary bg-primary/10 font-medium text-primary-ink" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            {showDates && (
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-muted-foreground">
                  Od
                  <input type="date" value={range[0]} max={today} onChange={(ev) => ev.target.value && setRange(([, b]) => [ev.target.value, b])} className={cn(fieldClass, "mt-1 font-mono tabular-nums")} />
                </label>
                <label className="text-xs text-muted-foreground">
                  Do
                  <input type="date" value={range[1]} max={today} onChange={(ev) => ev.target.value && setRange(([a]) => [a, ev.target.value])} className={cn(fieldClass, "mt-1 font-mono tabular-nums")} />
                </label>
              </div>
            )}
            <DocLangPicker lang={lang} onLang={(l) => (card ? setSiteDocLang(card.id, l) : setAllLang(l))} untranslated={untranslated} />
            {hasGeo && (
              <label className="flex items-center gap-2 text-sm coarse:min-h-11">
                <Checkbox checked={withGeo} onCheckedChange={(v) => reportGeoStore.set(v === true)} />Linki do map przy wpisach
              </label>
            )}
          </div>

          {bossEdit && <RecipientsForm boss={boss} group={group} onDone={() => setBossEdit(false)} />}

          <div className="bg-muted/30 px-3 py-4 sm:px-6">
            <ReportPaper report={report} words={words} />
          </div>

          {/* Jedna główna akcja — wysłanie przez WhatsApp; „Udostępnij” obok, reszta w „Więcej”. */}
          <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-background px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row-reverse sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-2 sm:justify-end" data-testid="whatsapp-row">
              {ownReport ? (
                <p className="ui-hint min-w-0 flex-1" data-testid="own-report-note">Twoje zlecenie — bez wysyłki szefowi ani do grupy.</p>
              ) : boss || group ? (
                <>
                  {boss && (
                    // Na telefonie sam „Szefowi” — imię nie mieści się obok drugiego przycisku; zostaje w nazwie dla czytnika.
                    <Button onClick={sendToBoss} disabled={empty} aria-label={`Szefowi${boss.name ? ` (${boss.name})` : ""}`} className="min-w-0 flex-1 coarse:h-11 sm:flex-none">
                      <MessageCircle className="mr-1.5 size-4 shrink-0" aria-hidden />
                      <span className="truncate">Szefowi{boss.name && <span className="max-sm:hidden"> ({boss.name})</span>}</span>
                    </Button>
                  )}
                  {group && (
                    <Button variant={boss ? "outline" : "default"} onClick={sendToGroup} disabled={empty} aria-label={`Do grupy „${group.name}”`} className="min-w-0 flex-1 coarse:h-11 sm:flex-none">
                      <Users className="mr-1.5 size-4 shrink-0" aria-hidden />
                      <span className="truncate">Do grupy<span className={cn(boss && "max-sm:hidden")}> „{group.name}”</span></span>
                    </Button>
                  )}
                  {!bossEdit && (
                    <Button variant="ghost" size="sm" onClick={() => setBossEdit(true)} aria-label="Odbiorcy" title="Odbiorcy" className="shrink-0 text-muted-foreground coarse:h-11 coarse:w-11 max-sm:px-0">
                      <UserPen className="size-4 sm:mr-1.5" aria-hidden /><span className="max-sm:hidden">Odbiorcy</span>
                    </Button>
                  )}
                </>
              ) : (
                <Button onClick={() => setBossEdit(true)} className="min-w-0 flex-1 coarse:h-11 sm:flex-none">
                  <MessageCircle className="mr-1.5 size-4 shrink-0" aria-hidden />
                  <span className="truncate">WhatsApp: dodaj szefa lub grupę</span>
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {canShare && (
                <Button variant="outline" onClick={share} disabled={empty} className="min-w-0 flex-1 coarse:h-11 sm:flex-none">
                  <Share2 className="mr-1.5 size-4" aria-hidden />Udostępnij{files.length > 0 ? ` (${files.length} zdj.)` : ""}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" disabled={empty} className={cn("coarse:h-11", !canShare && "flex-1 sm:flex-none")}>
                    <Ellipsis className="mr-1.5 size-4" aria-hidden />Więcej
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="top" className="min-w-48">
                  <DropdownMenuItem onSelect={() => void copy()} className="coarse:min-h-11">
                    <Copy className="mr-2 size-4" aria-hidden />Kopiuj tekst
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={toNote} className="coarse:min-h-11">
                    <FilePlusCorner className="mr-2 size-4" aria-hidden />Do notatki
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setPrinting(true)} className="coarse:min-h-11">
                    <Printer className="mr-2 size-4" aria-hidden />Drukuj / PDF
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void pdf()} className="coarse:min-h-11">
                    <FileDown className="mr-2 size-4" aria-hidden />PDF raportu (plik)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </ResponsiveDialogContent>
      </Dialog>
      {printing && <ReportPrint report={report} words={words} onDone={() => setPrinting(false)} />}
    </>
  );
}

/** Pliki zdjęć do `navigator.share`, bez metadanych (GPS z aparatu); brakujące na tym urządzeniu pomija. */
function useShareFiles(refs: string[], title: string): File[] {
  const [files, setFiles] = useState<File[]>([]);
  const key = refs.slice(0, SHARE_MAX_FILES).join(",");
  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- otwarcie raportu ustawia zakres od dzisiejszej daty (Date.now w renderze zabrania reguła purity) / brak plików do udostępnienia
    if (!key || typeof navigator.canShare !== "function") { setFiles([]); return; }
    const base = title.replace(/[\\/:*?"<>|—]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "raport";
    void Promise.all(key.split(",").map((ref) => imageStore.get(ref).catch(() => undefined))).then((recs) => {
      if (!alive) return;
      const out: File[] = [];
      recs.forEach((rec, i) => {
        if (!rec) return;
        const ext = rec.type.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
        out.push(new File([stripImageMetadata(new Uint8Array(rec.bytes))], `${base} ${i + 1}.${ext}`, { type: rec.type }));
      });
      setFiles(out);
    });
    return () => { alive = false; };
  }, [key, title]);
  return files;
}

/** Raport jak kartka: ten sam układ w podglądzie i na wydruku. */

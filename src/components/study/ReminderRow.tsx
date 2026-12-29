/**
 * Wiersz przypomnienia nad dziennikiem budowy (§5.5): ikona per rodzaj i tekst z kontekstem budowy.
 * Wydzielony z `StudyJournal.tsx`.
 */
import { CalendarClock, ClipboardCheck, FileText, Gauge, Package, ShieldCheck, TriangleAlert, Truck, Wrench } from "lucide-react";
import { dniPl, pluralPl } from "@/lib/plural";
import { type StudyReminder } from "@/lib/study/reminders";
import { CoverPhotoButton } from "./CoverPhotoButton";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Nazwa budowy w zdaniu: bardzo długa zasłaniałaby na telefonie resztę przypomnienia. */
const short = (name: string) => (name.length > 40 ? `${name.slice(0, 38).trimEnd()}…` : name);
/** Pierwsze trzy pozycje, reszta jako liczba. */
const some = (items: readonly string[]) => `${items.slice(0, 3).join(", ")}${items.length > 3 ? ` i ${items.length - 3} więcej` : ""}`;

/** Dokąd prowadzi przycisk: filtr otwartych problemów, nowy wpis z próbą albo karta budowy. */
type ReminderAction = "problems" | "test" | "card";
const ACTION_LABEL: Record<ReminderAction, string> = { problems: "Pokaż otwarte", test: "Dodaj próbę", card: "Karta budowy" };

type Kind = StudyReminder["kind"];
interface ReminderView<R extends StudyReminder, A extends ReminderAction> {
  icon: typeof TriangleAlert;
  action: A;
  text: (r: R) => string;
}

/** Ikona, treść i akcja każdego rodzaju w jednym miejscu: nowy rodzaj bez wpisu tutaj nie przejdzie typów. */
const REMINDER_VIEW: { [K in Kind]: ReminderView<Extract<StudyReminder, { kind: K }>, K extends "stale-problems" ? "problems" : "test" | "card"> } = {
  "job-today": { icon: CalendarClock, action: "card", text: (r) => `Zlecenie „${short(r.site)}” dziś o ${r.time}.` },
  "stale-problems": {
    icon: TriangleAlert, action: "problems",
    text: (r) => `${r.count} ${pluralPl(r.count, ["problem", "problemy", "problemów"])} otwarte od ponad 3 dni`,
  },
  "no-test": {
    icon: ClipboardCheck, action: "test",
    text: (r) => `Budowa „${short(r.site)}”: montaż bez protokołu próby. Zapisz próbę przed zakryciem.`,
  },
  "pre-cover-test": {
    icon: Gauge, action: "card",
    text: (r) => `Budowa „${short(r.site)}”: instalacja odhaczona, a protokołu próby nie ma. Zrób próbę przed zakryciem.`,
  },
  "late-order": {
    icon: Package, action: "card",
    text: (r) => `Budowa „${short(r.site)}”: zamówione ponad 3 dni temu i nie dojechało — ${some(r.items)}.`,
  },
  "delivery-today": { icon: Truck, action: "card", text: (r) => `Dostawa dziś na „${short(r.site)}”: ${some(r.items)}.` },
  "service-due": { icon: Wrench, action: "card", text: (r) => `Serwis „${short(r.site)}” na dziś: ${some(r.items)}.` },
  "quote-silent": {
    icon: FileText, action: "card",
    text: (r) => `Wycena „${short(r.site)}” wysłana ${dniPl(r.days)} temu i bez odpowiedzi klienta. Zadzwoń albo oznacz ją jako przyjętą lub odrzuconą.`,
  },
  "warranty-expiring": { icon: ShieldCheck, action: "card", text: (r) => `Gwarancja „${short(r.site)}” kończy się za ${dniPl(r.daysLeft)}.` },
};

/** `coverPhotos` — zdjęcia przed zakryciem tej budowy (P2.2); przy przypomnieniu „próba przed zakryciem” liczy się i jest „Zrób zdjęcia”. */
export function ReminderRow({ reminder: r, onShowProblems, onAddTest, onOpenCard, coverPhotos = 0 }: {
  reminder: StudyReminder;
  onShowProblems: () => void;
  /** Dostaje nazwę budowy — arkusz wpisu zna budowę po nazwie. */
  onAddTest: (siteName: string) => void;
  onOpenCard: (siteId: string) => void;
  coverPhotos?: number;
}) {
  // Wpis z mapy pasuje do rodzaju `r`, ale TypeScript nie łączy klucza z argumentem `text` — stąd rzutowanie.
  const { icon: Icon, action, text } = REMINDER_VIEW[r.kind] as ReminderView<StudyReminder, ReminderAction>;
  function show() {
    if (r.kind === "stale-problems") onShowProblems();
    else if (action === "test") onAddTest(r.site);
    else onOpenCard(r.siteId);
  }
  return (
    <li className={cn(cardVariant("status", "warning"), "flex flex-wrap items-start gap-2.5 bg-warning/10 p-3 text-sm sm:flex-nowrap")} data-reminder={r.kind}>
      <Icon className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1.5 phone:basis-[calc(100%-2rem)]">
        <p className="leading-snug">{text(r)}</p>
        {r.kind === "pre-cover-test" && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Zdjęcia przed zakryciem: <span className="font-mono tabular-nums text-foreground">{coverPhotos}</span></span>
            <CoverPhotoButton siteName={r.site} />
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={show}
        className="pressable shrink-0 self-center phone:ml-6.5 rounded-full border border-warning/60 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-warning/20 coarse:min-h-11 coarse:px-3.5 coarse:text-sm"
      >
        {ACTION_LABEL[action]}
      </button>
    </li>
  );
}

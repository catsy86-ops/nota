/**
 * Wiersz przypomnienia nad dziennikiem budowy (§5.5): ikona per rodzaj i tekst z kontekstem budowy.
 * Wydzielony z `StudyJournal.tsx`.
 */
import { ClipboardCheck, FileText, Gauge, Package, TriangleAlert, Truck, Wrench } from "lucide-react";
import { pluralPl } from "@/lib/plural";
import { type StudyReminder } from "@/lib/study/reminders";
import { CoverPhotoButton } from "./CoverPhotoButton";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";


const REMINDER_ICON: Partial<Record<StudyReminder["kind"], typeof TriangleAlert>> = {
  "stale-problems": TriangleAlert,
  "late-order": Package,
  "delivery-today": Truck,
  "service-due": Wrench,
  "quote-silent": FileText,
  "pre-cover-test": Gauge,
  "no-test": ClipboardCheck,
};

/** Nazwa budowy w zdaniu: bardzo długa zasłaniałaby na telefonie resztę przypomnienia. */
const short = (name: string) => (name.length > 40 ? `${name.slice(0, 38).trimEnd()}…` : name);

/** `coverPhotos` — zdjęcia przed zakryciem tej budowy (P2.2); przy przypomnieniu „próba przed zakryciem” liczy się i jest „Zrób zdjęcia”. */
export function ReminderRow({ reminder: r, onShow, coverPhotos = 0 }: { reminder: StudyReminder; onShow: () => void; coverPhotos?: number }) {
  const text =
    r.kind === "stale-problems"
      ? `${r.count} ${pluralPl(r.count, ["problem", "problemy", "problemów"])} otwarte od ponad 3 dni`
      : r.kind === "late-order"
        ? `Budowa „${short(r.site)}”: zamówione ponad 3 dni temu i nie dojechało — ${r.items.slice(0, 3).join(", ")}${r.items.length > 3 ? ` i ${r.items.length - 3} więcej` : ""}.`
        : r.kind === "service-due"
          ? `Serwis „${short(r.site)}” na dziś: ${r.items.slice(0, 3).join(", ")}${r.items.length > 3 ? ` i ${r.items.length - 3} więcej` : ""}.`
          : r.kind === "delivery-today"
            ? `Dostawa dziś na „${short(r.site)}”: ${r.items.slice(0, 3).join(", ")}${r.items.length > 3 ? ` i ${r.items.length - 3} więcej` : ""}.`
            : r.kind === "quote-silent"
            ? `Wycena „${short(r.site)}” wysłana ${r.days} ${pluralPl(r.days, ["dzień", "dni", "dni"])} temu i bez odpowiedzi klienta. Zadzwoń albo oznacz ją jako przyjętą lub odrzuconą.`
            : r.kind === "pre-cover-test"
            ? `Budowa „${short(r.site)}”: instalacja odhaczona, a protokołu próby nie ma. Zrób próbę przed zakryciem.`
            : `Budowa „${short(r.site)}”: montaż bez protokołu próby. Zapisz próbę przed zakryciem.`;
  // Każdy rodzaj przypomnienia ma swoją ikonę, żeby dało się je odróżnić bez czytania (§9 W5).
  const Icon = REMINDER_ICON[r.kind] ?? TriangleAlert;
  return (
    <li className={cn(cardVariant("status", "warning"), "flex flex-wrap items-start gap-2.5 bg-warning/10 p-3 text-sm sm:flex-nowrap")} data-reminder={r.kind}>
      <Icon className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1.5 phone:basis-[calc(100%-2rem)]">
        <p className="leading-snug">{text}</p>
        {r.kind === "pre-cover-test" && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Zdjęcia przed zakryciem: <span className="font-mono tabular-nums text-foreground">{coverPhotos}</span></span>
            <CoverPhotoButton siteName={r.site} />
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onShow}
        className="pressable shrink-0 self-center phone:ml-6.5 rounded-full border border-warning/60 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-warning/20 coarse:min-h-11 coarse:px-3.5 coarse:text-sm"
      >
        {r.kind === "stale-problems" ? "Pokaż otwarte" : r.kind === "late-order" || r.kind === "service-due" || r.kind === "pre-cover-test" || r.kind === "quote-silent" ? "Karta budowy" : r.kind === "no-test" ? "Dodaj próbę" : "Pokaż wpisy budowy"}
      </button>
    </li>
  );
}

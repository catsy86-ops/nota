import { createContext, useContext, useId, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { SectionCard } from "@/components/ui/section-card";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { changedViewPrefs, resetViewPrefKeys, useViewPrefs, VIEW_PREF_LABELS, type ViewPrefs } from "@/lib/viewPrefs";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Reset tylko ustawień z jednej sekcji (faza 3a). Potwierdzenie wymienia, co się zmieni; gdy wszystko
 * już jest domyślne, przycisk jest wyłączony — nie ma czego resetować.
 */
export function ResetSectionButton({ title, keys }: { title: string; keys: readonly (keyof ViewPrefs)[] }) {
  useViewPrefs(); // przerysowanie po zmianie ustawień, żeby lista była aktualna
  const [open, setOpen] = useState(false);
  const changed = changedViewPrefs(keys);
  return (
    <div className="flex justify-end">
      <Button type="button" variant="ghost" size="sm" disabled={changed.length === 0} onClick={() => setOpen(true)} className="coarse:h-11">
        Przywróć domyślne w tej sekcji
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Przywrócić domyślne: {title}?</AlertDialogTitle>
            <AlertDialogDescription>
              Zmienią się: {changed.map((k) => VIEW_PREF_LABELS[k]).join(", ") || "nic — wszystko już jest domyślne"}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => { resetViewPrefKeys(keys); toast.success(`Przywrócono domyślne: ${title}`); }}>
              Przywróć
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Poziom nagłówka sekcji: 3 na karcie, 4 wewnątrz `SettingsGroup` (hierarchia dla czytnika ekranu). */
const SectionLevel = createContext<3 | 4>(3);

/**
 * Sekcja każdej zakładki Ustawień: jedna karta (`SectionCard`, nowy plan 5.1; U5.1). Tytuł to nagłówek, nie akapit;
 * jedno zdanie wyjaśnienia idzie w `description` (pod tytułem), a nie jako akapit z ujemnym marginesem w treści.
 * Reset („Przywróć domyślne…”) jest na grupę sekcji, nie na kartę — `ResetSectionButton` pod grupą.
 */
export function Section({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return <SectionCard level={useContext(SectionLevel)} title={title} description={description} bodyClassName="space-y-2">{children}</SectionCard>;
}

/**
 * Grupa sekcji z nagłówkiem (plan motywów 3.4: Wygląd w czterech częściach). `id` jest celem skoku
 * z paska grup; `scroll-mt` zostawia miejsce na przyklejony pasek (na dotyku wyższy: przyciski 44 px).
 */
export function SettingsGroup({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-14 coarse:scroll-mt-20 space-y-4">
      <h3 id={headingId} className="border-b border-border/60 pb-1.5 text-base font-semibold text-foreground">{title}</h3>
      <SectionLevel.Provider value={4}>{children}</SectionLevel.Provider>
    </section>
  );
}

/**
 * Zwinięty blok rzadkich ustawień. Lista po dwukropku mówi, co jest w środku; `id` trafia do `aria-controls`, po którym
 * paleta poleceń rozwija blok (`settingsIndex.ts`, pole `expand`).
 */
export function AdvancedBlock({ id, contents, open, onOpenChange, className, children }: { id: string; contents: string; open: boolean; onOpenChange: (open: boolean) => void; className?: string; children: React.ReactNode }) {
  return (
    <>
      <button type="button" onClick={() => onOpenChange(!open)} aria-expanded={open} aria-controls={id}
        className={cn(cardVariant("inset"), "pressable flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm coarse:min-h-11", className)}>
        <span>{open ? "Zwiń" : "Pokaż"}: {contents}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div id={id} className="space-y-4">{children}</div>}
    </>
  );
}

/**
 * Sekcja z długą listą, zwinięta: tytuł zostaje nagłówkiem, a przycisk mówi, co jest ustawione („widoczne 8 z 9”).
 * Opis pokazuje się dopiero po rozwinięciu. Po zamknięciu Ustawień wraca do zwiniętej.
 */
export function FoldedSection({ id, title, state, description, children }: { id: string; title: string; state: string; description?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Section title={title} description={open ? description : undefined}>
      <AdvancedBlock id={id} contents={state} open={open} onOpenChange={setOpen}><div className="space-y-2">{children}</div></AdvancedBlock>
    </Section>
  );
}

/**
 * Label + description + switch row shared by every settings tab. Przełącznik ma nazwę dostępną
 * (etykieta z `aria-labelledby`), żeby czytnik ekranu mówił, czym jest.
 */
/**
 * Strzałki w grupie radio (wzorzec ARIA): przechodzą do następnej/poprzedniej opcji z zawijaniem,
 * zaznaczają ją i przenoszą fokus. Działa dla przycisków z `role="radio"` w `role="radiogroup"`.
 */
export function moveRadio<T>(e: KeyboardEvent<HTMLElement>, values: readonly T[], current: T, onChange: (v: T) => void) {
  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const i = values.indexOf(current);
  const nextIndex = (i + step + values.length) % values.length;
  onChange(values[nextIndex]);
  const group = e.currentTarget.closest<HTMLElement>("[role=\"radiogroup\"]");
  const radios = Array.from(group?.querySelectorAll<HTMLElement>("[role=\"radio\"]") ?? []);
  requestAnimationFrame(() => radios[nextIndex]?.focus());
}

export function ToggleRow({ label, desc, checked, onCheck, disabled }: { label: string; desc: string; checked: boolean; onCheck: (v: boolean) => void; /** Nie do zmiany teraz — `desc` ma mówić dlaczego. */ disabled?: boolean }) {
  const labelId = useId();
  return (
    <div className={cn(cardVariant("inset"), "flex items-center justify-between gap-4 px-4 py-3")}>
      <div className="min-w-0">
        <p id={labelId} className="text-sm font-semibold">{label}</p>
        <p className="ui-hint mt-0.5">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheck} disabled={disabled} aria-labelledby={labelId} />
    </div>
  );
}

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Download, FolderInput, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { formatFileSize } from "@/lib/attachments";
import type { PhotoPlan } from "@/lib/backup/photoParts";
import { dayKey } from "@/lib/dayKey";
import { saveBackupBlob } from "@/lib/downloadBlob";
import { pluralPl } from "@/lib/plural";
import { cn } from "@/lib/utils";
import { Section } from "./SettingsShared";

const filesPl = (n: number) => `${n} ${pluralPl(n, ["plik", "pliki", "plików"])}`;
const message = (err: unknown) => (err instanceof DOMException && err.name === "QuotaExceededError" ? "Brakuje miejsca na urządzeniu" : err instanceof Error ? err.message : undefined);

/** Kopia zdjęć i plików w częściach (`lib/backup/photoParts.ts`): każda część zapisuje się osobnym stuknięciem, bo przeglądarki blokują serię pobrań. */
export function PhotoParts() {
  const [plan, setPlan] = useState<PhotoPlan | null>(null);
  const [saved, setSaved] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<"plan" | "import" | number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function prepare() {
    setBusy("plan");
    try {
      const { planPhotoParts } = await import("@/lib/backup/photoParts");
      setPlan(await planPhotoParts());
      setSaved(new Set());
    } catch (err) {
      toast.error("Nie udało się przygotować kopii zdjęć", { description: message(err) });
    } finally { setBusy(null); }
  }

  async function save(index: number) {
    if (!plan) return;
    setBusy(index);
    try {
      const { buildPhotoPart } = await import("@/lib/backup/photoParts");
      const { blob, missing } = await buildPhotoPart(plan, index);
      const outcome = await saveBackupBlob(blob, `notki-zdjecia-${dayKey()}-${index + 1}-z-${plan.parts.length}.zip`);
      if (outcome === "cancelled") return;
      if (outcome === "failed") { toast.error("Nie udało się zapisać tej części"); return; }
      // Telefon nie potwierdził zapisu: bez ptaszka, żeby część nie zginęła po cichu.
      if (outcome === "unsure") { toast("Sprawdź, czy plik się zapisał", { description: "Telefon tego nie potwierdził. W razie czego zapisz tę część jeszcze raz." }); return; }
      setSaved((s) => new Set(s).add(index));
      if (missing) toast.warning(`W tej części brakuje: ${filesPl(missing)}`, { description: "Zniknęły z urządzenia po przygotowaniu listy." });
    } catch (err) {
      toast.error("Nie udało się zapisać tej części", { description: message(err) });
    } finally { setBusy(null); }
  }

  async function load(files: File[]) {
    if (!files.length) return;
    setBusy("import");
    let added = 0, known = 0, damaged = 0;
    const failed: string[] = [];
    try {
      const { countMissingFiles, importPhotoPart } = await import("@/lib/backup/photoParts");
      for (const f of files) {
        try {
          const r = await importPhotoPart(f);
          added += r.added; known += r.known; damaged += r.damaged;
        } catch (err) { failed.push(`${f.name}: ${message(err) ?? "nie udało się wczytać"}`); }
      }
      const missing = await countMissingFiles();
      const description = [
        known ? `Już tu były: ${filesPl(known)}.` : "",
        damaged ? `Uszkodzone i pominięte: ${filesPl(damaged)}.` : "",
        missing ? `Wpisom brakuje jeszcze: ${filesPl(missing)}.` : "",
        ...failed,
      ].filter(Boolean).join(" ") || undefined;
      const title = `Dodano ${filesPl(added)}`;
      if (failed.length === files.length) toast.error("Nie udało się wczytać kopii zdjęć", { description: failed.join(" "), duration: 12000 });
      else if (failed.length || damaged || missing) toast.warning(title, { description, duration: 12000 });
      else toast.success(title, { description });
      setPlan(null);
    } catch (err) {
      toast.error("Nie udało się wczytać kopii zdjęć", { description: message(err) });
    } finally { setBusy(null); }
  }

  return (
    <Section title="Kopia zdjęć i plików">
      <p className="ui-hint">
        Pełna kopia mieści do 100 MB zdjęć z budowy i załączników. Tu zapiszesz wszystkie, w częściach po około 50 MB. Części nie są szyfrowane hasłem. Na nowym telefonie najpierw przywróć pełną kopię, a potem wczytaj części.
      </p>
      {plan && plan.count > 0 && (
        <ul className={cn(cardVariant("inset"), "divide-y divide-border/60 text-sm")} aria-label="Części kopii zdjęć">
          {plan.parts.map((p, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1">
                Część {i + 1} z {plan.parts.length}
                <span className="ui-hint block tabular-nums">{filesPl(p.files.length)}, {formatFileSize(p.bytes)}</span>
              </span>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => void save(i)} loading={busy === i} disabled={busy !== null}
                aria-label={`${saved.has(i) ? "Zapisana. Zapisz ponownie" : "Zapisz"} część ${i + 1}`}>
                {saved.has(i) ? <Check className="size-3.5" /> : <Download className="size-3.5" />}
                {saved.has(i) ? "Zapisana" : "Zapisz"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {plan?.count === 0 && <p className="ui-meta" role="status">Nie ma tu zdjęć ani plików do zapisania.</p>}
      {!!plan?.missing && <p role="alert" className="text-xs text-warning-ink">Na tym urządzeniu brakuje: {filesPl(plan.missing)}. Zrób kopię zdjęć także na urządzeniu, które je ma.</p>}
      {!plan && (
        <Button variant="outline" className="w-full gap-2" onClick={() => void prepare()} loading={busy === "plan"} disabled={busy !== null}>
          <Images className="size-4" /> Przygotuj kopię zdjęć
        </Button>
      )}
      <Button variant="outline" className="w-full gap-2" onClick={() => input.current?.click()} loading={busy === "import"} disabled={busy !== null}>
        <FolderInput className="size-4" /> Wczytaj kopię zdjęć
      </Button>
      <input ref={input} type="file" accept=".zip,application/zip" multiple className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="photo-parts-input"
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void load(files); }} />
    </Section>
  );
}

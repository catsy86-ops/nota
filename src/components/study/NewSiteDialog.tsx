import { useRef, useState } from "react";
import { FileUp, Contact } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { findSiteByName, freeSiteId, SITE_FIELD_MAX, SITE_NAME_MAX, type SiteInfo } from "@/lib/study/sites";
import { SITE_PHONE_MAX, hasContactPicker, pickContact } from "@/lib/study/contact";
import { toast } from "sonner";
import { ClientDatalist } from "@/components/clients/ClientDatalist";
import { fillFromClient, findClientByName, proposeClient } from "@/lib/clients/siteClient";
import { getClients } from "@/lib/clients/store";
import { getStudy, saveSiteCard, setSiteRate } from "@/lib/study/store";
import { getSitePoints } from "@/lib/study/pointsStore";
import { applySitePattern, patternFromSite, useSitePatterns } from "@/lib/study/sitePatterns";
import { JOB_SCOPE_MAX } from "@/lib/study/jobs";
import { setJobMeta } from "@/lib/study/jobsStore";
import type { SitePackage } from "@/lib/study/sitePackage";
import { readSitePackageFile } from "@/lib/study/sitePackageIo";
import { tradeOf, tradePack } from "@/lib/study/trades/registry";
import type { TradeId } from "@/lib/study/trades/types";
import { useCurrentSite } from "@/lib/study/currentSite";
import { followTrade, useTradePrefs } from "@/lib/study/tradePrefs";
import { TradeChoice } from "./SiteTradeRow";

interface NewSiteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Budowy już istniejące — do sprawdzenia nazwy. */
  dir: readonly SiteInfo[];
  /** Po zapisie: id nowej budowy (rodzic otwiera jej kartę, żeby dopisać adres i resztę). */
  onCreated: (id: string) => void;
  /** Otwarcie od razu jako zlecenie własne (fucha). */
  initialJob?: boolean;
  /** H5.2: wczytany plik `.budowa` — rodzic pokazuje podgląd scalenia. */
  onPackage?: (pkg: SitePackage) => void;
}

const PATTERN_PREFIX = "w:";
const EMPTY = { name: "", client: "", phone: "", address: "", scope: "", templateSiteId: "" };

/**
 * „Nowa budowa” bez wpisu: sama nazwa, reszta na karcie. Id daje `freeSiteId`: zwykle z nazwy, więc
 * ta sama budowa ma to samo id na każdym urządzeniu, a zajęte przez przemianowaną kartę — losowe. Nazwa zajęta przez inną budowę jest odrzucana.
 * „Zlecenie własne” (H3.4) to ta sama karta z wpisem w mapie zleceń; szybkie założenie: klient,
 * telefon, adres i co zrobić — wycenę dopisuje się na karcie.
 */
export function NewSiteDialog({ open, onOpenChange, dir, onCreated, initialJob = false, onPackage }: NewSiteDialogProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(EMPTY);
  const patterns = useSitePatterns();
  const [job, setJob] = useState(initialJob);
  // Branża nowej budowy: wybrana tutaj, wzięta z szablonu albo bieżąca. Przy jednej włączonej okno o nią nie pyta.
  const { on: enabledTrades } = useTradePrefs();
  const { trade: onScreen } = useCurrentSite();
  const [picked, setPicked] = useState<TradeId | null>(null);
  const trade = picked ?? onScreen;
  const { examples } = tradePack(trade);
  const trimmed = form.name.trim();
  const clash = trimmed ? findSiteByName(dir, trimmed) : undefined;
  const error = !trimmed ? null : clash ? `Jest już budowa „${clash.name}”` : null;
  const field = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function reset() {
    setForm(EMPTY);
    setJob(initialJob);
    setPicked(null);
  }

  /** Szablon niesie swoją branżę: etapy i punkty elektryka nie pasują do budowy hydraulika. */
  function pickTemplate(value: string) {
    setForm((f) => ({ ...f, templateSiteId: value }));
    const source = value.startsWith(PATTERN_PREFIX) ? patterns.find((p) => p.id === value.slice(PATTERN_PREFIX.length)) : dir.find((s) => s.id === value);
    if (source) setPicked(tradeOf(source));
  }

  async function pickPackage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const r = await readSitePackageFile(file);
    if (!r.ok) { toast.error(r.error); return; }
    reset();
    onOpenChange(false);
    onPackage?.(r.pkg);
  }

  function create() {
    if (!trimmed || error) return;
    const id = freeSiteId(dir, trimmed);
    const base = job
      ? { name: trimmed, address: form.address.trim(), investor: form.client.trim(), ...(form.phone.trim() ? { phone: form.phone.trim() } : {}) }
      : { name: trimmed, address: "", investor: "" };
    // R4.4: wartość „w:<id>” to zapisany wzorzec; inaczej id budowy (B3.7), z której robimy wzorzec w locie.
    // Kopiujemy etapy, pomieszczenia z punktami i stawkę; braki (mają stan), wpisy, zdjęcia i pieniądze — nie.
    // Etapy i pomieszczenia z punktami przechodzą bez stanów; z budowy także stawka. `saveSiteCard` zapisuje tylko pola
    // formularza, więc resztę dopisują osobne akcje.
    const sel = form.templateSiteId;
    const isPattern = sel.startsWith(PATTERN_PREFIX);
    const template = !isPattern && sel ? dir.find((s) => s.id === sel) : null;
    const pattern = isPattern
      ? patterns.find((p) => p.id === sel.slice(PATTERN_PREFIX.length))
      : template ? patternFromSite(template.name, template, getSitePoints(template.id), Date.now()) : null;
    if (!saveSiteCard(id, { ...base, trade })) return;
    // Bez wybranej budowy ekran pokazuje ostatnią z bieżącej branży, a ma to być ta nowa. Wybranej nie ruszamy: następny
    // wpis trafiłby na nie tę budowę, a sama zmiana branży rozjechałaby się z nagłówkiem.
    if (!getStudy().site.trim()) followTrade(trade);
    if (pattern) applySitePattern(id, pattern);
    if (template?.rate) setSiteRate(id, template.rate);
    if (job) setJobMeta(id, { scope: form.scope.trim() || undefined });
    // Najwyżej jeden dymek: pytanie o klienta zastępuje potwierdzenie, a założone zlecenie i tak widać na ekranie.
    const asked = job && proposeClient(id, { investor: base.investor, phone: form.phone.trim(), address: form.address.trim() }).kind === "unmatched";
    reset();
    // P0.5: ten sam czasownik co na przycisku („Utwórz budowę” → „Utworzono budowę”).
    if (!asked) toast.success(job ? `Utworzono zlecenie „${trimmed}”` : `Utworzono budowę „${trimmed}”`);
    onCreated(id);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      {/* Wpisanych danych klienta nie kasuje przypadkowe stuknięcie obok okna. */}
      <DialogContent className="sm:max-w-sm" onInteractOutside={(e) => { if (Object.values(form).some((v) => v.trim())) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{job ? "Nowe zlecenie" : "Nowa budowa"}</DialogTitle>
          <DialogDescription>
            {job ? "Klient i co zrobić. Wycenę i termin dopiszesz na karcie." : "Wystarczy nazwa. Adres, inwestora i resztę dopiszesz na karcie."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Rodzaj">
          {([[false, "Budowa szefa", "Dziennik, godziny, raport"], [true, "Zlecenie własne", "Klient, wycena, faktura"]] as const).map(([v, label, desc]) => (
            <button key={label} type="button" aria-pressed={job === v} onClick={() => setJob(v)}
              className={cn("pressable flex flex-col justify-start rounded-field border px-3 py-2 text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                job === v ? "border-primary bg-primary/10" : "border-input hover:bg-muted/50")}>
              <span className="ui-label block">{label}</span>
              <span className="block text-xs text-muted-foreground">{desc}</span>
            </button>
          ))}
        </div>
        <form className="space-y-3 pt-1" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <Field label={job ? "Nazwa zlecenia" : "Nazwa budowy"} error={error || null}>
            {(c) => <Input {...c} value={form.name} maxLength={SITE_NAME_MAX} autoFocus onChange={field("name")} placeholder={job ? `np. ${examples.jobName}` : "np. Lipowa 5"} className={cn("shake-invalid", c.className)} />}
          </Field>
          {(enabledTrades.length > 1 || !enabledTrades.includes(trade)) && (
            <div className="space-y-1.5" data-testid="new-site-trade">
              <p className="text-sm font-medium leading-none">Branża</p>
              <TradeChoice label="Branża" options={enabledTrades.includes(trade) ? enabledTrades : [...enabledTrades, trade]} value={trade}
                // Szablon z innej branży przestaje pasować, więc wybór branży go zdejmuje.
                onChange={(t) => { setPicked(t); if (t !== trade) setForm((f) => ({ ...f, templateSiteId: "" })); }} />
            </div>
          )}
          {!job && (patterns.length > 0 || dir.length > 0) && (
            <div className="space-y-1.5">
              <Label htmlFor="new-site-template">Jak poprzednia budowa</Label>
              <Select id="new-site-template" value={form.templateSiteId} onChange={(e) => pickTemplate(e.target.value)}
                className="w-full">
                <option value="">bez szablonu</option>
                {patterns.length > 0 && (
                  <optgroup label="Wzorce">
                    {patterns.map((p) => <option key={p.id} value={`${PATTERN_PREFIX}${p.id}`}>{p.name}</option>)}
                  </optgroup>
                )}
                {dir.length > 0 && (
                  <optgroup label="Budowy">
                    {dir.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </optgroup>
                )}
              </Select>
            </div>
          )}
          {job && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Klient">
                  {(c) => <><Input {...c} value={form.client} maxLength={SITE_FIELD_MAX} list="new-job-client-list" autoComplete="off" onChange={field("client")}
                    // Telefon i adres klienta wchodzą dopiero po wyjściu z pola (nie przy każdym znaku).
                    onBlur={() => { const known = findClientByName(getClients(), form.client); if (known) setForm((f) => ({ ...f, ...fillFromClient(known, f) })); }} />
                  <ClientDatalist id="new-job-client-list" /></>}
                </Field>
                <Field label="Telefon">
                  {(c) => <div className="flex gap-1">
                    <Input {...c} value={form.phone} maxLength={SITE_PHONE_MAX} onChange={field("phone")} type="tel" inputMode="tel" autoComplete="off" className="flex-1" />
                    {hasContactPicker() && (
                      <Button type="button" size="sm" variant="outline" onClick={async () => { const contact = await pickContact(); if (contact) setForm((f) => ({ ...f, phone: contact.tel, client: f.client || contact.name || "" })); }} className="coarse:h-10 coarse:w-11" title="Z kontaktów" aria-label="Wybierz klienta z kontaktów" data-testid="pick-contact">
                        <Contact className="size-4" aria-hidden />
                      </Button>
                    )}
                  </div>}
                </Field>
              </div>
              <Field label="Adres">
                {(c) => <Input {...c} value={form.address} maxLength={SITE_FIELD_MAX} onChange={field("address")} autoComplete="off" />}
              </Field>
              <div className="space-y-1.5">
                <Label htmlFor="new-job-scope">Co zrobić</Label>
                <textarea id="new-job-scope" value={form.scope} maxLength={JOB_SCOPE_MAX} rows={2} onChange={field("scope")}
                  placeholder={`np. ${examples.jobScope}`}
                  className="w-full rounded-field border border-input bg-background px-3 py-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring sm:text-sm" />
              </div>
            </>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {onPackage && !job && (
              <>
                <input ref={fileRef} type="file" accept=".budowa,application/json" className="hidden" onChange={(e) => void pickPackage(e)} data-testid="site-package-file" />
                <Button type="button" variant="ghost" className="mr-auto text-muted-foreground" onClick={() => fileRef.current?.click()} title="Plik .budowa od szefa albo pomocnika">
                  <FileUp className="mr-1.5 size-4" aria-hidden />Z pliku
                </Button>
              </>
            )}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Anuluj</Button>
            <Button type="submit" disabled={!trimmed || !!error}>{job ? "Utwórz zlecenie" : "Utwórz budowę"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

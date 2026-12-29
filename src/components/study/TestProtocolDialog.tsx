import { dateLocal } from "@/lib/dateFormat";
import { useCallback, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { NoteImage } from "@/components/NoteImage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { haptic } from "@/lib/haptics";
import { imageStore } from "@/lib/imageStore";
import { ensureCompany } from "@/lib/study/company";
import { addEntryImage, setTestProtocol } from "@/lib/study/journalActions";
import { JOURNAL_MAX_IMAGES, type JournalEntry } from "@/lib/study/journalEntry";
import { storePhoto } from "@/lib/study/photoEntry";
import { useSiteDirectory } from "@/lib/study/store";
import { entrySiteId } from "@/lib/study/siteKey";
import { buildTestProtocol, defaultSystem, GAS_NOTICE, SIGNER_MAX, TEST_SYSTEM_LABEL, TEST_SYSTEMS, type TestSystem } from "@/lib/study/testProtocol";
import { cn } from "@/lib/utils";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";
import { photoSaveFailed } from "./useJournalPhotoEdits";
import { pdfFailed } from "@/lib/study/pdfOffline";
import { failToast } from "@/lib/study/failToast";
import { docLangOf, docName, docT, type DocLang } from "@/lib/study/docLang";
import { setSiteDocLang } from "@/lib/study/siteActions";
import { DocLangPicker } from "./DocLangPicker";

/**
 * P3.1 / P3.2 Protokół próby z wpisu z próbą szczelności: rodzaj instalacji, zdjęcie manometru (jedno ze zdjęć wpisu),
 * podpis inwestora albo kierownika i PDF w układzie protokołu odbioru, z odciskiem w stopce (B4.4).
 */
export function TestProtocolDialog({ entry, open, onOpenChange }: { entry: JournalEntry; open: boolean; onOpenChange: (open: boolean) => void }) {
  const test = entry.test;
  const dir = useSiteDirectory();
  const [system, setSystem] = useState<TestSystem>(entry.testSystem ?? (test ? defaultSystem(test) : "woda"));
  const [photo, setPhoto] = useState<string | null>(entry.testPhoto ?? null);
  const [signer, setSigner] = useState(entry.testSigner ?? "");
  const [resign, setResign] = useState(!entry.testSignature);
  const [padEmpty, setPadEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  const siteOf = (e: JournalEntry) => dir.find((s) => s.id === entrySiteId(e));
  // Wybór pamięta budowa; wpis bez budowy ma go tylko na czas otwarcia okna.
  const [lang, setLang] = useState<DocLang>(() => docLangOf(siteOf(entry)));
  const pad = useRef<SignaturePadHandle>(null);
  const camera = useRef<HTMLInputElement>(null);
  const onPadChange = useCallback((e: boolean) => setPadEmpty(e), []);
  if (!test) return null;

  function pickLang(next: DocLang) {
    setLang(next);
    const site = siteOf(entry);
    if (site) setSiteDocLang(site.id, next);
  }
  const untranslated = new Set<string>();
  docName(lang, entry.text.trim(), untranslated);

  /** Zapis pól protokołu we wpisie; nowy podpis trafia do magazynu obrazów. Zwraca wpis po zapisie. */
  async function save(): Promise<JournalEntry | null> {
    let signature: string | null | undefined;
    if (resign && !padEmpty) {
      const blob = await pad.current?.toBlob();
      if (blob) signature = await imageStore.putBlob(blob);
    }
    return setTestProtocol(entry.id, { system, photo, signer, ...(signature !== undefined ? { signature } : {}) });
  }

  /** PR4: manometr prosto z aparatu. Zdjęcie trafia do wpisu od razu, a do protokołu razem z „Zapisz”. */
  async function onPhoto(file: File) {
    setBusy(true);
    try {
      const ref = await storePhoto(file);
      if (!ref) { toast.error("Nie udało się zmniejszyć zdjęcia do 2 MB"); return; }
      if (!addEntryImage(entry.id, ref)) { toast.error("Nie dodano zdjęcia do wpisu"); return; }
      setPhoto(ref);
      haptic("success");
    } catch (err) {
      photoSaveFailed(err);
    } finally {
      setBusy(false);
    }
  }

  async function onSave() {
    setBusy(true);
    try {
      if (await save()) { haptic("success"); toast.success("Zapisano protokół próby"); onOpenChange(false); }
    } catch (err) {
      failToast("Nie udało się zapisać protokołu próby", err);
    } finally {
      setBusy(false);
    }
  }

  async function onPdf() {
    setBusy(true);
    try {
      const saved = await save();
      if (!saved?.test) return;
      const site = siteOf(saved) ?? { name: saved.site || "Bez budowy" };
      const p = buildTestProtocol({ ...saved, test: saved.test }, site);
      const [{ blobToDataUrl, sharePdf, signatureDataUrl }, { buildTestProtocolPdf, testProtocolPdfName }, { generateDocumentFingerprint, fingerprintCode }, { registerFingerprint }] = await Promise.all([
        import("@/lib/study/pdfWriter"), import("@/lib/study/testProtocolPdf"), import("@/lib/study/documentFingerprint"), import("@/lib/study/fingerprintStore"),
      ]);
      const rec = p.photo ? await imageStore.get(p.photo) : undefined;
      const photoPdf = rec ? { dataUrl: await blobToDataUrl(new Blob([rec.bytes], { type: rec.type })), caption: docT(lang, "Manometr") } : undefined;
      const sig = p.signature ? await signatureDataUrl({ image: p.signature }) : undefined;
      const company = await ensureCompany();
      if (company === null) return;
      const fp = await generateDocumentFingerprint(JSON.stringify({ v: 1, kind: "próba", company, protocol: p, ...(lang === "pl" ? {} : { lang }) })).catch(() => null);
      const blob = await buildTestProtocolPdf(p, { company, lang, photo: photoPdf, signatureDataUrl: sig, ...(fp ? { footer: `${docT(lang, "Odcisk dokumentu")}: ${fingerprintCode(fp.hash)}` } : {}) });
      if (fp) registerFingerprint({ hash: fp.hash, site: site.name, kind: "protokół próby", at: fp.date });
      const outcome = await sharePdf(blob, testProtocolPdfName(site.name, lang));
      if (outcome === "downloaded") toast.success("Zapisano protokół próby PDF");
      if (outcome !== "cancelled") onOpenChange(false);
    } catch {
      pdfFailed("Nie udało się przygotować PDF protokołu próby");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="test-protocol">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle>Protokół próby szczelności</DialogTitle>
          <DialogDescription>Wartości z protokołu wpisu. Zdjęcie manometru zrób teraz albo wybierz spośród zdjęć wpisu; podpis składa inwestor albo kierownik palcem na ekranie.</DialogDescription>
        </div>
        <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void onSave(); }}>
          <div className="space-y-1">
            <p className="ui-label" id={`sys-${entry.id}`}>Instalacja</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`sys-${entry.id}`}>
              {TEST_SYSTEMS.map((s) => (
                <Button key={s} type="button" variant="chip" size="chip-md" aria-pressed={system === s} onClick={() => { setSystem(s); if (entry.testSystem && s !== entry.testSystem) setResign(true); }} className={system === s ? "font-medium" : "text-muted-foreground"}>{TEST_SYSTEM_LABEL[s]}</Button>
              ))}
            </div>
            {system === "gaz" && <p className="ui-hint" data-testid="test-protocol-gas">{GAS_NOTICE}</p>}
          </div>

          <div className="space-y-1">
            <p className="ui-label" id={`gauge-${entry.id}`}>Zdjęcie manometru</p>
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden data-testid="test-protocol-camera"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onPhoto(f); }} />
            {entry.images.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`gauge-${entry.id}`}>
                {entry.images.map((ref, i) => (
                  <Button key={ref} type="button" variant="ghost" aria-pressed={photo === ref} onClick={() => setPhoto(photo === ref ? null : ref)}
                    aria-label={`Zdjęcie ${i + 1} jako manometr`}
                    className={cn("h-auto rounded-field border-2 p-0.5", photo === ref ? "border-primary" : "border-transparent")}>
                    <NoteImage thumb imageRef={ref} alt="" className="size-14 rounded-field object-cover coarse:size-16" placeholderClassName="size-14 rounded-field coarse:size-16" />
                  </Button>
                ))}
              </div>
            )}
            {entry.images.length < JOURNAL_MAX_IMAGES
              ? <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => camera.current?.click()} className="coarse:h-11"><Camera className="size-4" aria-hidden />Zrób zdjęcie</Button>
              : <p className="ui-hint">Wpis ma już {JOURNAL_MAX_IMAGES} zdjęć. Wybierz jedno z nich.</p>}
          </div>

          <Field label="Podpisuje (inwestor albo kierownik)" optional>
            {(p) => <Input {...p} value={signer} maxLength={SIGNER_MAX} onChange={(e) => setSigner(e.currentTarget.value)} placeholder="np. Anna Nowak" />}
          </Field>
          {resign ? (
            <>
              {entry.testSignature && entry.testSystem && system !== entry.testSystem && (
                <p className="text-sm text-warning-ink" role="status" data-testid="test-protocol-resign">Zmieniono instalację — poprzedni podpis nie obejmie tego protokołu. Poproś o podpis jeszcze raz.</p>
              )}
              <SignaturePad ref={pad} onChange={onPadChange} label="Pole podpisu — podpis palcem albo myszą nad linią" />
            </>
          ) : (
            <p className="ui-hint flex flex-wrap items-center gap-2" data-testid="test-protocol-signed">
              Podpisano{entry.testSigned ? ` ${dateLocal(new Date(entry.testSigned))}` : ""}.
              <Button type="button" size="sm" variant="outline" onClick={() => setResign(true)} className="coarse:h-11">Podpisz ponownie</Button>
            </p>
          )}

          <DocLangPicker lang={lang} onLang={pickLang} untranslated={[...untranslated]} />

          <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
            <Button type="submit" variant="outline" disabled={busy} className="coarse:h-11">Zapisz</Button>
            <Button type="button" onClick={() => void onPdf()} disabled={busy} className="coarse:h-11" data-testid="test-protocol-pdf">{busy ? "Przygotowuję…" : "PDF protokołu"}</Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}

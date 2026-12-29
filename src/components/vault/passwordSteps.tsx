import { useRef, useState } from "react";
import { Copy, Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { scheduleClipboardClear } from "@/lib/clipboardClear";
import { downloadBlob } from "@/lib/downloadBlob";
import { printRecoveryCode, type RecoveryPrintTexts } from "@/lib/recoveryPrint";
import { cn } from "@/lib/utils";
import { MIN_PASSWORD_LENGTH, passwordStrength } from "@/lib/vault";

/** Wspólne kroki ustawiania hasła: skarbiec (`VaultDialogs`) i kopia zapasowa (`BackupEncryption`). */

function StrengthMeter({ password }: { password: string }) {
  const s = passwordStrength(password);
  // 4.3: kolory z tokenów stanu, a poziom zawsze też słowem obok (sam kolor nie niesie informacji).
  const tone = s.score >= 3 ? "bg-success" : s.score === 2 ? "bg-warning" : "bg-destructive";
  const ink = s.score >= 3 ? "text-success-ink" : s.score === 2 ? "text-warning-ink" : "text-destructive-ink";
  return (
    <div data-testid="password-strength">
      {/* Czytnik słyszy tylko zmianę poziomu siły, nie każdy znak. */}
      <span role="status" className="sr-only">{password ? s.label : ""}</span>
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full", s.score >= i ? tone : "bg-muted")} />
        ))}
      </div>
      <p className="mt-1 text-2xs text-muted-foreground">
        {password ? <><span className={cn("font-medium", ink)}>{s.label}</span> · {[...password].length} znaków</> : `Co najmniej ${MIN_PASSWORD_LENGTH} znaków; im dłuższe, tym lepiej (np. kilka słów).`}
      </p>
    </div>
  );
}

export function NewPasswordFields({ label = "Nowe hasło", confirmLabel = "Powtórz nowe hasło", autoFocus, password, setPassword, confirm, setConfirm }: {
  label?: string; confirmLabel?: string; autoFocus?: boolean;
  password: string; setPassword: (v: string) => void; confirm: string; setConfirm: (v: string) => void;
}) {
  const mismatch = confirm.length > 0 && confirm !== password;
  return (
    <>
      <div className="space-y-1.5">
        <Field label={label}>
          {(c) => <Input {...c} type="password" autoFocus={autoFocus} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <StrengthMeter password={password} />
      </div>
      <Field label={confirmLabel} error={mismatch ? "Hasła się różnią." : null}>
        {(c) => <Input {...c} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
      </Field>
    </>
  );
}

interface RecoveryTexts { intro: string; file: string; fileName: string; print?: RecoveryPrintTexts }
const VAULT_TEXTS: RecoveryTexts = {
  intro: "To jedyny raz, kiedy widzisz ten kod. Zapisz go poza urządzeniem (wydruk, menedżer haseł). Kto go zna, może odblokować Twoje notatki.",
  file: "Kod awaryjny skarbca notki\n\n{kod}\n\nKto zna ten kod, może odblokować Twoje prywatne notatki. Trzymaj go osobno od urządzeń.\n",
  fileName: "notki-kod-awaryjny.txt",
};

/** Kod awaryjny pokazany raz: kopiowanie, plik, wydruk i potwierdzenie zapisania. `texts` — skarbiec albo kopia. */
export function RecoveryCodeStep({ code, onClose, texts = VAULT_TEXTS, closeLabel = "Gotowe" }: { code: string; onClose: () => void; texts?: RecoveryTexts; closeLabel?: string }) {
  const [saved, setSaved] = useState(false);
  // Czyszczenie schowka (S1.9) zostaje zaplanowane także po zamknięciu kroku — nie anulujemy go przy odmontowaniu.
  const cancelClear = useRef<() => void>(() => {});

  async function copy() {
    try { await navigator.clipboard.writeText(code); cancelClear.current(); cancelClear.current = scheduleClipboardClear(code); toast.success("Skopiowano kod awaryjny", { description: "Schowek wyczyści się za minutę." }); } catch { toast.error("Nie udało się skopiować — przepisz kod ręcznie"); }
  }
  function download() {
    const blob = new Blob([texts.file.replace("{kod}", code)], { type: "text/plain" });
    downloadBlob(blob, texts.fileName);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {texts.intro}
      </p>
      {/* 4.4: karta z kodem w grupach po 4 (JetBrains Mono), po 4 w wierszu. Zwykły tekst w linii z przygaszonym
          myślnikiem — zaznaczenie i kopiowanie dają dokładnie `XXXX-XXXX-…`, bez przełamań z siatki. */}
      <p data-testid="recovery-code" className="select-all mx-auto max-w-[26ch] rounded-field border border-border bg-muted/40 px-3 py-3 text-center font-mono text-base leading-relaxed tracking-wider tabular-nums">
        {code.split("-").map((g, i, all) => (
          <span key={i}>{g}{i < all.length - 1 && <span className="text-muted-foreground">-</span>}</span>
        ))}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={copy}><Copy className="size-3.5 mr-1.5" />Kopiuj</Button>
        <Button type="button" variant="outline" size="sm" onClick={download}><Download className="size-3.5 mr-1.5" />Pobierz .txt</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => printRecoveryCode(code, texts.print)}><Printer className="size-3.5 mr-1.5" />Drukuj</Button>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox className="mt-0.5 coarse:h-6 coarse:w-6" checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
        <span>Kod jest zapisany w bezpiecznym miejscu.</span>
      </label>
      <ResponsiveDialogFooter>
        <Button type="button" disabled={!saved} onClick={onClose}>{closeLabel}</Button>
      </ResponsiveDialogFooter>
    </div>
  );
}

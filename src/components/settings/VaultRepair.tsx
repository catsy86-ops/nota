import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { KeyRound, Wrench } from "lucide-react";
import { dateLong } from "@/lib/dateFormat";
import { toast } from "@/lib/notify";
import { pluralPl } from "@/lib/plural";
import { privateNotes, VaultThrottledError, type RepairCandidate, type RepairPlan, type RepairPreview, type RepairResult } from "@/lib/privateNotes";
import { VaultError } from "@/lib/vault";

const notesPl = (n: number) => `${n} ${pluralPl(n, ["notatkę", "notatki", "notatek"])}`;

/** Skąd pochodzi nagłówek, którym naprawiamy — słowami, które użytkownik zna. */
function sourceText(plan: Pick<RepairPlan, "source" | "at">): string {
  if (plan.source === "pin") return "danych zapamiętanych na tym urządzeniu";
  const day = plan.at ? ` z ${dateLong(plan.at)}` : "";
  return plan.source === "prev" ? `wcześniejszych danych skarbca${day}` : `kopii dziennej${day}`;
}

type Refusal = Extract<RepairPreview | RepairResult, { ok: false }>["reason"];
const REFUSED: Record<Refusal, string> = {
  "not-corrupt": "Skarbiec jest już sprawny. Odblokuj go hasłem.",
  newer: "Skarbiec zapisała nowsza wersja aplikacji. Zaktualizuj aplikację na tym urządzeniu.",
  busy: "Skarbiec jest teraz używany. Poczekaj chwilę i spróbuj ponownie.",
  changed: "Dane skarbca zmieniły się w trakcie naprawy. Sprawdź jeszcze raz.",
  "no-candidates": "Na tym urządzeniu nie ma danych do naprawy. Spróbuj na innym urządzeniu albo przywróć pełną kopię.",
  "no-recovery": "Znalezione dane nie mają kodu awaryjnego. Podaj hasło.",
  "opens-nothing": "Dane pasują do starszego skarbca, ale nie otwiera żadnej notatki. Nic nie zmieniono.",
  "copy-failed": "Nie udało się zapisać kopii bezpieczeństwa, więc nic nie zmieniono. Zwolnij miejsce na urządzeniu i spróbuj ponownie.",
};

function errorText(err: unknown): string {
  if (err instanceof VaultThrottledError) return `Za dużo prób. Spróbuj ponownie za ${Math.max(1, Math.ceil((err.retryAt - Date.now()) / 1000))} s.`;
  const code = err instanceof VaultError ? err.code : null;
  if (code === "bad-password") return "To hasło nie pasuje do żadnych zapamiętanych danych skarbca.";
  if (code === "bad-recovery") return "Ten kod awaryjny nie pasuje do żadnych zapamiętanych danych skarbca.";
  return "Naprawa się nie udała. Nic nie zmieniono.";
}

/**
 * SK2: naprawa skarbca z uszkodzonymi danymi. Trzy kroki w jednej ramce: szukanie danych na urządzeniu, sprawdzenie
 * hasłem albo kodem awaryjnym (pokazuje, ile notatek się otworzy) i dopiero zapis. Po zapisie od razu odblokowuje.
 * Montować tylko przy `privateNotes.headerState() === "corrupt"`.
 */
export function VaultRepair() {
  const [candidates, setCandidates] = useState<RepairCandidate[] | null>(null);
  const [mode, setMode] = useState<"password" | "code">("password");
  const [secret, setSecret] = useState("");
  const [plan, setPlan] = useState<RepairPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** Jedna operacja naraz; błąd trafia do ramki, nie do dymku, bo dotyczy tego, co jest w polu. */
  async function run(step: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await step(); } catch (err) { setSecret(""); setPlan(null); setError(errorText(err)); } finally { setBusy(false); }
  }

  const search = () => run(async () => setCandidates(await privateNotes.repairCandidates()));

  const check = () => run(async () => {
    const r = await privateNotes.previewRepair(candidates ?? [], mode === "password" ? { password: secret } : { recoveryCode: secret });
    if (r.ok) setPlan(r.plan);
    else setError(REFUSED[r.reason]);
  });

  const apply = () => run(async () => {
    if (!plan) return;
    const r = await privateNotes.applyRepair(plan);
    if (r.ok === false) { setPlan(null); setError(REFUSED[r.reason]); return; }
    // Naprawa sama nie otwiera skarbca. Ramka znika z ekranu razem z uszkodzeniem, więc dalej mówi już tylko dymek.
    const open = mode === "password" ? privateNotes.unlock(secret) : privateNotes.unlockWithRecoveryCode(secret);
    const unlocked = await open.then(() => true, () => false);
    toast.success("Skarbiec naprawiony", {
      description: unlocked
        ? `Otwiera ${notesPl(r.opened)} z ${r.total}.${plan.superseded ? " Zmień teraz hasło skarbca, bo wróciło starsze." : ""}`
        : "Odblokuj go hasłem albo kodem awaryjnym.",
    });
  });

  const box = "space-y-2.5 rounded-field bg-warning/15 px-3 py-2.5";
  // Jeden komunikat na ramkę: pusty wynik szukania to też odpowiedź, więc trafia w to samo miejsce co błąd.
  const message = <p role="alert" className="text-sm text-destructive-ink empty:hidden">{error || (candidates?.length === 0 ? REFUSED["no-candidates"] : "")}</p>;

  if (!candidates || !candidates.length) {
    return (
      <div className={box} data-testid="vault-repair">
        <p className="text-sm">Aplikacja poszuka sprawnych danych skarbca na tym urządzeniu i w kopiach dziennych. Zrób to szybko: kopie dzienne są trzymane około tygodnia.</p>
        {message}
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void search()} className="coarse:h-11">
          <Wrench className="mr-1.5 size-3.5" aria-hidden />{busy ? "Szukam…" : candidates ? "Szukaj ponownie" : "Znajdź dane do naprawy"}
        </Button>
      </div>
    );
  }

  if (plan) {
    return (
      <div className={box} role="group" aria-label="Potwierdzenie naprawy skarbca" data-testid="vault-repair">
        <p className="title-card" data-testid="vault-repair-plan">
          {plan.total === 0 ? "Dane pasują. W skarbcu nie ma teraz notatek." : `Otworzy się ${plan.opened} z ${plan.total} ${pluralPl(plan.total, ["notatki", "notatek", "notatek"])}.`}
        </p>
        <p className="text-sm">
          Naprawa skorzysta z {sourceText(plan)}.
          {plan.opened < plan.total && " Pozostałe notatki zostaną zaszyfrowane, nic nie zostanie usunięte."}
        </p>
        {plan.superseded && <p className="text-sm">To dane sprzed zmiany hasła. Po naprawie ustaw nowe hasło skarbca.</p>}
        <p className="text-2xs text-muted-foreground">Przed zmianą zapisze się kopia wszystkich notatek na tym urządzeniu.</p>
        {message}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void apply()} className="coarse:h-11">{busy ? "Naprawiam…" : "Napraw skarbiec"}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setPlan(null); setSecret(""); }} className="coarse:h-11">Wróć</Button>
        </div>
      </div>
    );
  }

  const label = mode === "password" ? "Hasło uszkodzonego skarbca" : "Kod awaryjny uszkodzonego skarbca";
  return (
    <form className={box} aria-label="Naprawa skarbca" data-testid="vault-repair" onSubmit={(e) => { e.preventDefault(); if (secret) void check(); }}>
      <p className="text-sm">Znaleziono dane skarbca. Podaj hasło albo kod awaryjny, żeby sprawdzić, ile notatek się otworzy. Na tym etapie nic się nie zmienia.</p>
      <Segmented label="Czym sprawdzić" value={mode} onChange={(v) => { setMode(v); setSecret(""); setError(""); }}
        options={[{ value: "password", label: "Hasło" }, { value: "code", label: "Kod awaryjny" }]} />
      <div className="flex gap-2">
        <Input type={mode === "password" ? "password" : "text"} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={mode === "password" ? "Hasło skarbca" : "Kod awaryjny"} aria-label={label}
          autoComplete="off" spellCheck={false} disabled={busy} className="min-w-0 coarse:h-11" />
        <Button type="submit" size="sm" variant="outline" disabled={busy || !secret} className="shrink-0 coarse:h-11">
          <KeyRound className="mr-1.5 size-3.5" aria-hidden />{busy ? "Sprawdzam…" : "Sprawdź"}
        </Button>
      </div>
      {message}
    </form>
  );
}

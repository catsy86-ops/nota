import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Select } from "@/components/ui/select";
import { parseNum, plNum } from "@/lib/study/calc";
import {
  AMPACITY_SOURCE, BREAKERS, cableLength, conductivity, CONDUCTORS, DROP_LIMIT, DROP_SIZES, DROP_SOURCE, LAY_METHODS,
  loadCurrent, PHASES, pickBreaker, pickCable, voltageDrop, type Conductor, type LayMethod, type Phase,
} from "@/lib/study/electric";
import { Chips, Result } from "./CalculatorParts";

const fieldClass =
  "h-11 w-full min-w-0 rounded-field border border-input bg-background px-3 font-mono text-base tabular-nums outline-hidden focus:ring-2 focus:ring-ring";

const PHASE_OPTIONS = (Object.keys(PHASES) as Phase[]).map((id) => ({ id, label: PHASES[id].label }));
const CONDUCTOR_IDS = Object.keys(CONDUCTORS) as Conductor[];

type LoadKind = "power" | "current";
const LOAD_OPTIONS: readonly { id: LoadKind; label: string }[] = [{ id: "power", label: "Z mocy" }, { id: "current", label: "Z prądu" }];

/** Spadek napięcia na jednym odcinku przewodu. */
export function VoltageDropCalc() {
  const [phase, setPhase] = useState<Phase>("1f");
  const [kind, setKind] = useState<LoadKind>("power");
  // Osobne pola: 2000 W po przełączeniu nie może stać się 2000 A.
  const [power, setPower] = useState("");
  const [current, setCurrent] = useState("");
  const [length, setLength] = useState("");
  const [area, setArea] = useState("2.5");
  const [conductor, setConductor] = useState<Conductor>("cu");
  const amps = kind === "power" ? loadCurrent(phase, parseNum(power)) : parseNum(current);
  const drop = voltageDrop(phase, amps, parseNum(length), Number(area), conductor);
  const { label, resistivity } = CONDUCTORS[conductor];

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Spadek napięcia">
      <h3 className="font-semibold">Spadek napięcia</h3>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        <Chips label="Zasilanie" options={PHASE_OPTIONS} value={phase} onChange={setPhase} />
        <Chips label="Z czego liczysz" options={LOAD_OPTIONS} value={kind} onChange={setKind} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {kind === "power" ? (
          <label className="space-y-1 text-xs text-muted-foreground">
            Moc [W]
            <input inputMode="decimal" value={power} onChange={(e) => setPower(e.target.value)} placeholder="np. 2300" className={fieldClass} />
          </label>
        ) : (
          <label className="space-y-1 text-xs text-muted-foreground">
            Prąd [A]
            <input inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="np. 10" className={fieldClass} />
          </label>
        )}
        <label className="space-y-1 text-xs text-muted-foreground">
          Długość trasy [m]
          <input inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} placeholder="np. 20" className={fieldClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Przekrój [mm²]
          <Select value={area} onChange={(e) => setArea(e.target.value)} className="h-11 w-full font-mono text-base tabular-nums" aria-label="Przekrój [mm²]">
            {DROP_SIZES.map((s) => <option key={s} value={s}>{plNum(s)}</option>)}
          </Select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Żyła
          <Select value={conductor} onChange={(e) => setConductor(e.target.value as Conductor)} className="h-11 w-full text-base" aria-label="Żyła">
            {CONDUCTOR_IDS.map((id) => <option key={id} value={id}>{CONDUCTORS[id].label}</option>)}
          </Select>
        </label>
      </div>
      <Result label={phase === "3f" ? "Spadek między fazami" : "Spadek"} value={drop ? plNum(drop.volts, 2) : null} unit="V" testId="calc-vdrop-volts" />
      <Result label={`Spadek względem ${PHASES[phase].volt} V`} value={drop ? plNum(drop.percent, 2) : null} unit="%" testId="calc-vdrop-percent" />
      {drop && drop.percent > DROP_LIMIT.lighting && (
        <p className="text-xs text-warning-ink" role="note">
          {drop.percent > DROP_LIMIT.other
            ? `Więcej niż zalecane ${DROP_LIMIT.other}% — policz większy przekrój albo krótszą trasę.`
            : `Więcej niż zalecane ${DROP_LIMIT.lighting}% dla oświetlenia.`}
        </p>
      )}
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Zalecana granica: {DROP_LIMIT.lighting}% oświetlenie, {DROP_LIMIT.other}% pozostałe — od początku instalacji do odbiornika, razem z linią zasilającą. Projekt może wymagać mniej.</li>
        <li>Długość w jedną stronę, tak jak biegnie trasa.</li>
        <li>
          {label} nagrzana w normalnej pracy: {plNum(resistivity, 4)} Ω·mm²/m, czyli 1,25 × rezystywność w 20 °C (przewodność {plNum(conductivity(conductor))} m/(Ω·mm²)). Cos φ = 1, bez reaktancji.
        </li>
        <li>{DROP_SOURCE}</li>
      </ul>
    </section>
  );
}

/** Najmniejszy wyłącznik i przekrój z mocy odbiornika. */
export function CableSizeCalc() {
  const [phase, setPhase] = useState<Phase>("1f");
  const [power, setPower] = useState("");
  const [cosPhi, setCosPhi] = useState("1");
  const [method, setMethod] = useState<LayMethod>("C");
  const cores = PHASES[phase].loadedCores;
  const ib = loadCurrent(phase, parseNum(power), parseNum(cosPhi));
  const breaker = ib !== null ? pickBreaker(ib) : null;
  const cable = breaker !== null ? pickCable(breaker, method, cores) : null;

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Przekrój i zabezpieczenie">
      <h3 className="font-semibold">Przekrój i zabezpieczenie</h3>
      <Chips label="Zasilanie" options={PHASE_OPTIONS} value={phase} onChange={setPhase} />
      <Chips label="Sposób ułożenia" options={LAY_METHODS} value={method} onChange={setMethod} />
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs text-muted-foreground">
          Moc [W]
          <input inputMode="decimal" value={power} onChange={(e) => setPower(e.target.value)} placeholder="np. 3500" className={fieldClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Cos φ (do 1)
          <input inputMode="decimal" value={cosPhi} onChange={(e) => setCosPhi(e.target.value)} className={fieldClass} />
        </label>
      </div>
      <Result label="Prąd obciążenia Ib" value={ib !== null ? plNum(ib, 2) : null} unit="A" testId="calc-cable-ib" />
      <Result label="Najmniejszy wyłącznik In" value={breaker !== null ? plNum(breaker) : null} unit="A" testId="calc-cable-breaker" />
      <Result label="Najmniejszy przekrój miedzi" value={cable ? plNum(cable.areaMm2) : null} unit="mm²" testId="calc-cable-area" />
      <Result label={`Obciążalność Iz (${method}, ${cores} żyły obciążone)`} value={cable ? plNum(cable.iz) : null} unit="A" testId="calc-cable-iz" />
      {ib !== null && breaker === null && (
        <p className="text-xs text-warning-ink" role="note">
          Prąd powyżej {BREAKERS[BREAKERS.length - 1]} A — poza zakresem tego kalkulatora.
        </p>
      )}
      <p className="ui-hint">
        Wynik nie uwzględnia wiązek przewodów, temperatury innej niż 30 °C, spadku napięcia ani pętli zwarcia — sprawdza to projekt albo elektryk z uprawnieniami.
      </p>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Warunek: Ib ≤ In ≤ Iz.</li>
        <li>{AMPACITY_SOURCE}</li>
      </ul>
    </section>
  );
}

interface Row { id: number; length: string; times: string }
const MAX_ROWS = 12;

/** Długość kabla z zapasem na końce i zapasem procentowym. */
export function CableLengthCalc() {
  const [rows, setRows] = useState<Row[]>([{ id: 1, length: "", times: "1" }]);
  const [endCm, setEndCm] = useState("0");
  const [reserve, setReserve] = useState("0");
  const patch = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  // Wiersz bez długości jest pomijany; wpisany z błędem daje „—”, żeby suma nie wyszła po cichu za mała.
  const runs = rows.filter((r) => r.length.trim() !== "").map((r) => ({ lengthM: parseNum(r.length), times: parseNum(r.times) }));
  const result = cableLength(runs, parseNum(endCm), parseNum(reserve));

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Długość kabla z zapasem">
      <h3 className="font-semibold">Długość kabla z zapasem</h3>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              Odcinek {i + 1} [m]
              <input inputMode="decimal" value={r.length} onChange={(e) => patch(r.id, { length: e.target.value })} placeholder="np. 12" className={fieldClass} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">
              Ile razy
              <input inputMode="numeric" value={r.times} onChange={(e) => patch(r.id, { times: e.target.value })} aria-label={`Odcinek ${i + 1}: ile razy`} className={fieldClass} />
            </label>
            <Button
              type="button"
              onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.id !== r.id) : rs))}
              disabled={rows.length === 1}
              aria-label={`Usuń odcinek ${i + 1}`}
              variant="ghost" size="icon" className="size-11 text-muted-foreground"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        onClick={() => setRows((rs) => [...rs, { id: Math.max(...rs.map((x) => x.id)) + 1, length: "", times: "1" }])}
        disabled={rows.length >= MAX_ROWS}
        variant="chip" size="chip-md" className="text-muted-foreground"
      >
        <Plus className="size-4" aria-hidden />Kolejny odcinek
      </Button>
      <div className="grid grid-cols-2 gap-2">
        {/* Zaznaczenie przy wejściu: wpisana liczba zastępuje „0”. */}
        <label className="space-y-1 text-xs text-muted-foreground">
          Zapas na koniec [cm]
          <input inputMode="decimal" value={endCm} onChange={(e) => setEndCm(e.target.value)} onFocus={(e) => e.target.select()} className={fieldClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Zapas [%]
          <input inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} onFocus={(e) => e.target.select()} className={fieldClass} />
        </label>
      </div>
      <Result label="Razem z zapasem" value={result ? plNum(result.totalM) : null} unit="m" testId="calc-cable-length-total" />
      <Result label="Krążki po 100 m" value={result ? plNum(result.coils) : null} unit="szt." testId="calc-cable-length-coils" />
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Zapas na koniec liczy się dwa razy dla każdego odcinka, a procent — od całości.</li>
        <li>Każdy typ przewodu policz osobno. Krążki wynikają z sumy metrów — resztki krótsze niż odcinek mogą wymagać kolejnego.</li>
      </ul>
    </section>
  );
}

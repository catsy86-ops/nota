import { Button } from "@/components/ui/button";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Select } from "@/components/ui/select";
import { parseNum, plNum } from "@/lib/study/calc";
import {
  AMPACITY_SOURCE, boardModules, BREAKERS, cableLength, conductivity, CONDUCTORS, CURVES, DEVICES, DROP_LIMIT, DROP_SIZES, DROP_SOURCE,
  GROUP_MAX, GROUPING, GROUPING_SOURCE, groupingFactor, HOME_POWER_SOURCE, HOME_WATER, homePower, HOMES_MAX, LAY_METHODS, loadCurrent, maxLoop,
  PHASES, pickBreaker, pickCable, ROW_MODULES, voltageDrop,
  type BreakerCurve, type Conductor, type DeviceId, type Grouping, type HomeWater, type LayMethod, type Phase,
} from "@/lib/study/electric";
import { Chips, Result } from "./CalculatorParts";

const fieldClass =
  "h-11 w-full min-w-0 rounded-field border border-input bg-background px-3 font-mono text-base tabular-nums outline-hidden focus:ring-2 focus:ring-ring";

const PHASE_OPTIONS = (Object.keys(PHASES) as Phase[]).map((id) => ({ id, label: PHASES[id].label }));
const GROUPING_OPTIONS = (Object.keys(GROUPING) as Grouping[]).map((id) => ({ id, label: GROUPING[id].label }));
const CONDUCTOR_IDS = Object.keys(CONDUCTORS) as Conductor[];

type LoadKind = "power" | "current";
const LOAD_OPTIONS: readonly { id: LoadKind; label: string }[] = [{ id: "power", label: "Z mocy" }, { id: "current", label: "Z prądu" }];

interface DropLine { phase: Phase; kind: LoadKind; power: string; current: string; length: string; area: string; conductor: Conductor }
const NEW_LINE: DropLine = { phase: "1f", kind: "power", power: "", current: "", length: "", area: "2.5", conductor: "cu" };

const dropOf = (l: DropLine) =>
  voltageDrop(l.phase, l.kind === "power" ? loadCurrent(l.phase, parseNum(l.power)) : parseNum(l.current), parseNum(l.length), Number(l.area), l.conductor);

/** Pola jednego odcinka; `name` odróżnia drugi odcinek w nazwach dla czytnika ekranu. */
function DropFields({ line: l, onChange, name }: { line: DropLine; onChange: (p: Partial<DropLine>) => void; name?: string }) {
  const aria = (label: string) => (name ? `${name}: ${label}` : label);
  return (
    <>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        <Chips label={aria("Zasilanie")} options={PHASE_OPTIONS} value={l.phase} onChange={(phase) => onChange({ phase })} />
        <Chips label={aria("Z czego liczysz")} options={LOAD_OPTIONS} value={l.kind} onChange={(kind) => onChange({ kind })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {/* Osobne pola: 2000 W po przełączeniu nie może stać się 2000 A. */}
        {l.kind === "power" ? (
          <label className="space-y-1 text-xs text-muted-foreground">
            Moc [W]
            <input inputMode="decimal" value={l.power} onChange={(e) => onChange({ power: e.target.value })} placeholder="np. 2300" aria-label={aria("Moc [W]")} className={fieldClass} />
          </label>
        ) : (
          <label className="space-y-1 text-xs text-muted-foreground">
            Prąd [A]
            <input inputMode="decimal" value={l.current} onChange={(e) => onChange({ current: e.target.value })} placeholder="np. 10" aria-label={aria("Prąd [A]")} className={fieldClass} />
          </label>
        )}
        <label className="space-y-1 text-xs text-muted-foreground">
          Długość trasy [m]
          <input inputMode="decimal" value={l.length} onChange={(e) => onChange({ length: e.target.value })} placeholder="np. 20" aria-label={aria("Długość trasy [m]")} className={fieldClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Przekrój [mm²]
          <Select value={l.area} onChange={(e) => onChange({ area: e.target.value })} className="h-11 w-full font-mono text-base tabular-nums" aria-label={aria("Przekrój [mm²]")}>
            {DROP_SIZES.map((s) => <option key={s} value={s}>{plNum(s)}</option>)}
          </Select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Żyła
          <Select value={l.conductor} onChange={(e) => onChange({ conductor: e.target.value as Conductor })} className="h-11 w-full text-base" aria-label={aria("Żyła")}>
            {CONDUCTOR_IDS.map((id) => <option key={id} value={id}>{CONDUCTORS[id].label}</option>)}
          </Select>
        </label>
      </div>
    </>
  );
}

/** Spadek napięcia na obwodzie, a po dodaniu linii zasilającej — na obu odcinkach razem. */
export function VoltageDropCalc() {
  const [line, setLine] = useState(NEW_LINE);
  const [feeder, setFeeder] = useState<DropLine | null>(null);
  const drop = dropOf(line);
  const feederDrop = feeder && dropOf(feeder);
  // Suma w procentach, bo odcinki mogą mieć różne napięcie odniesienia (linia 3-faz, obwód 1-faz).
  const total = !drop ? null : !feeder ? drop.percent : feederDrop ? drop.percent + feederDrop.percent : null;
  // Bez danych linii liczy się sam obwód: linia może spadek tylko zwiększyć, więc ostrzeżenie nie znika.
  const warned = total ?? drop?.percent ?? null;
  const { label, resistivity } = CONDUCTORS[line.conductor];

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Spadek napięcia">
      <h3 className="font-semibold">Spadek napięcia</h3>
      <DropFields line={line} onChange={(p) => setLine({ ...line, ...p })} />
      {feeder ? (
        <div className="space-y-2 rounded-field border border-dashed border-border p-3" role="group" aria-label="Linia zasilająca">
          <div className="flex items-center justify-between gap-2">
            <p className="ui-label">Linia zasilająca</p>
            <Button type="button" variant="ghost" size="icon" onClick={() => setFeeder(null)} aria-label="Usuń linię zasilającą" className="size-11 text-muted-foreground"><X className="size-4" aria-hidden /></Button>
          </div>
          <DropFields name="Linia zasilająca" line={feeder} onChange={(p) => setFeeder({ ...feeder, ...p })} />
          <Result label="Spadek na linii" value={feederDrop ? plNum(feederDrop.percent, 2) : null} unit="%" testId="calc-vdrop-feeder" />
        </div>
      ) : (
        <Button type="button" variant="chip" size="chip-md" className="text-muted-foreground" onClick={() => setFeeder({ ...NEW_LINE, phase: "3f", area: "10" })}>
          <Plus className="size-4" aria-hidden />Linia zasilająca
        </Button>
      )}
      <Result label={line.phase === "3f" ? "Spadek między fazami" : "Spadek"} value={drop ? plNum(drop.volts, 2) : null} unit="V" testId="calc-vdrop-volts" />
      <Result label={`Spadek względem ${PHASES[line.phase].volt} V`} value={drop ? plNum(drop.percent, 2) : null} unit="%" testId="calc-vdrop-percent" />
      {feeder && <Result label="Razem z linią zasilającą" value={total !== null ? plNum(total, 2) : null} unit="%" testId="calc-vdrop-total" />}
      {warned !== null && warned > DROP_LIMIT.lighting && (
        <p className="text-xs text-warning-ink" role="note">
          {warned > DROP_LIMIT.other
            ? `Więcej niż zalecane ${DROP_LIMIT.other}% — policz większy przekrój albo krótszą trasę.`
            : `Więcej niż zalecane ${DROP_LIMIT.lighting}% dla oświetlenia.`}
        </p>
      )}
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Zalecana granica: {DROP_LIMIT.lighting}% oświetlenie, {DROP_LIMIT.other}% pozostałe — od początku instalacji do odbiornika, razem z linią zasilającą. Projekt może wymagać mniej.</li>
        <li>Długość w jedną stronę, tak jak biegnie trasa.</li>
        {feeder && <li>Dla linii wpisz całe obciążenie, które przez nią płynie, nie tylko ten obwód. Linię 3-faz liczy się jak obciążoną równo na fazach.</li>}
        <li>
          {label} nagrzana w normalnej pracy: {plNum(resistivity, 4)} Ω·mm²/m, czyli 1,25 × rezystywność w 20 °C (przewodność {plNum(conductivity(line.conductor))} m/(Ω·mm²)). Cos φ = 1, bez reaktancji.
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
  const [together, setTogether] = useState("1");
  const [grouping, setGrouping] = useState<Grouping>("bundle");
  const k = groupingFactor(Number(together), grouping, method);
  const cable = breaker !== null && k !== null ? pickCable(breaker, method, cores, k) : null;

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
        <label className="space-y-1 text-xs text-muted-foreground">
          Obwody ułożone razem
          <Select value={together} onChange={(e) => setTogether(e.target.value)} className="h-11 w-full font-mono text-base tabular-nums" aria-label="Obwody ułożone razem">
            {Array.from({ length: GROUP_MAX }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </Select>
        </label>
      </div>
      {together !== "1" && method === "C" && <Chips label="Jak leżą razem" options={GROUPING_OPTIONS} value={grouping} onChange={setGrouping} />}
      <Result label="Prąd obciążenia Ib" value={ib !== null ? plNum(ib, 2) : null} unit="A" testId="calc-cable-ib" />
      <Result label="Najmniejszy wyłącznik In" value={breaker !== null ? plNum(breaker) : null} unit="A" testId="calc-cable-breaker" />
      <Result label="Najmniejszy przekrój miedzi" value={cable ? plNum(cable.areaMm2) : null} unit="mm²" testId="calc-cable-area" />
      <Result label={`Obciążalność Iz (${method}, ${cores} żyły obciążone)`} value={cable ? plNum(cable.iz) : null} unit="A" testId="calc-cable-iz" />
      {k !== null && k < 1 && <p className="ui-hint" data-testid="calc-cable-k">Obciążalność pomnożona przez {plNum(k, 2)}, bo obwodów razem jest {together}.</p>}
      {breaker !== null && cable === null && <p className="text-xs text-warning-ink" role="note">Potrzebny przekrój powyżej 25 mm² — poza zakresem tego kalkulatora.</p>}
      {ib !== null && breaker === null && (
        <p className="text-xs text-warning-ink" role="note">
          Prąd powyżej {BREAKERS[BREAKERS.length - 1]} A — poza zakresem tego kalkulatora.
        </p>
      )}
      <p className="ui-hint">
        Wynik nie uwzględnia temperatury innej niż 30 °C, spadku napięcia ani pętli zwarcia — sprawdza to projekt albo elektryk z uprawnieniami.
      </p>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Warunek: Ib ≤ In ≤ Iz.</li>
        <li>{AMPACITY_SOURCE}</li>
        <li>{GROUPING_SOURCE}</li>
      </ul>
    </section>
  );
}

const CURVE_OPTIONS = (Object.keys(CURVES) as BreakerCurve[]).map((id) => ({ id, label: id }));

/** Największa pętla zwarcia dla wyłącznika nadprądowego. Sama granica ze źródłem — wyniku pomiaru aplikacja nie ocenia. */
export function LoopCalc() {
  const [curve, setCurve] = useState<BreakerCurve>("B");
  const [amps, setAmps] = useState("16");
  const max = maxLoop(curve, Number(amps));
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Największa pętla zwarcia">
      <h3 className="font-semibold">Największa pętla zwarcia</h3>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Chips label="Charakterystyka wyłącznika" options={CURVE_OPTIONS} value={curve} onChange={setCurve} />
        <label className="w-28 space-y-1 text-xs text-muted-foreground">
          Prąd In [A]
          <Select value={amps} onChange={(e) => setAmps(e.target.value)} className="h-11 w-full font-mono text-base tabular-nums" aria-label="Prąd In [A]">
            {BREAKERS.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>
      </div>
      <Result label={`Prąd wyłączający Ia (${CURVES[curve]} × In)`} value={plNum(max.ia)} unit="A" testId="calc-loop-ia" />
      <Result label="Granica Zs = 230 V / Ia" value={plNum(max.ohm, 2)} unit="Ω" testId="calc-loop-max" />
      <Result label="Z zapasem 2/3" value={plNum(max.cold, 2)} unit="Ω" testId="calc-loop-cold" />
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Tylko układ TN (TN-S, TN-C, TN-C-S) i wyłącznik nadprądowy. Bezpieczniki i układ TT liczy się inaczej.</li>
        <li>Zapas 2/3: pomiar robi się na zimnych przewodach, a przy zwarciu są gorące. Które kryterium przyjąć, decyduje osoba z uprawnieniami.</li>
        <li>Wartości zaokrąglone w dół.</li>
        <li>Źródło: PN-HD 60364-4-41 (p. 411.4.4), PN-HD 60364-6 (załącznik informacyjny, 2/3), PN-EN 60898-1; krotności według przewodnika Sonel.</li>
      </ul>
    </section>
  );
}

const WATER_OPTIONS = (Object.keys(HOME_WATER) as HomeWater[]).map((id) => ({ id, label: HOME_WATER[id] }));

/** Moc zapotrzebowana mieszkania, domu albo kilku mieszkań na jednej linii. */
export function HomePowerCalc() {
  const [homes, setHomes] = useState("1");
  const [water, setWater] = useState<HomeWater>("own");
  const count = parseNum(homes);
  const power = homePower(count, water);
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Moc mieszkania">
      <h3 className="font-semibold">Moc mieszkania</h3>
      <Chips label="Wyposażenie" options={WATER_OPTIONS} value={water} onChange={setWater} />
      <label className="block space-y-1 text-xs text-muted-foreground">
        Ile mieszkań na linii (do {HOMES_MAX})
        <input inputMode="numeric" value={homes} onChange={(e) => setHomes(e.target.value)} onFocus={(e) => e.target.select()} className={fieldClass} />
      </label>
      <Result label="Moc zapotrzebowana" value={power ? plNum(power.kva) : null} unit="kVA" testId="calc-home-power" />
      <Result label="Prąd przy zasilaniu 3-faz" value={power ? plNum(power.amps) : null} unit="A" testId="calc-home-amps" />
      {power && power.row !== count && <p className="ui-hint">W tablicy nie ma {homes} mieszkań, więc wynik jest z wiersza {power.row}.</p>}
      {count !== null && count > HOMES_MAX && <p className="text-xs text-warning-ink" role="note">Powyżej {HOMES_MAX} mieszkań — poza zakresem tego kalkulatora.</p>}
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Dom jednorodzinny liczy się jak jedno mieszkanie. Z dwiema kuchniami albo łazienkami z podgrzewaniem wody na prąd — jak kilka mieszkań.</li>
        <li>Bez ogrzewania elektrycznego i ładowarki auta: ich moc dolicz osobno.</li>
        <li>Remont z gazem: tylko gdy nie będzie kuchni ani przepływowego podgrzewacza wody na prąd.</li>
        <li>{HOME_POWER_SOURCE} Przed projektem sprawdź aktualne wydanie normy.</li>
      </ul>
    </section>
  );
}

const ROW_OPTIONS = ROW_MODULES.map((n) => ({ id: String(n), label: `Rząd ${n}` }));

/** Ile modułów zajmą aparaty i ile rzędów ma mieć rozdzielnica. */
export function BoardModulesCalc() {
  const [counts, setCounts] = useState<Partial<Record<DeviceId, string>>>({});
  const [reserve, setReserve] = useState("0");
  const [perRow, setPerRow] = useState("12");
  // Puste pole to zero sztuk; wpisane z błędem daje „—”.
  const parsed = Object.fromEntries(Object.entries(counts).filter(([, v]) => v.trim() !== "").map(([id, v]) => [id, parseNum(v)]));
  const result = boardModules(parsed, parseNum(reserve), Number(perRow));
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Wielkość rozdzielnicy">
      <h3 className="font-semibold">Wielkość rozdzielnicy</h3>
      <div className="grid grid-cols-2 gap-2">
        {DEVICES.map((d) => (
          <label key={d.id} className="flex flex-col justify-end gap-1 text-xs text-muted-foreground">
            <span>{d.label} · {d.modules}&nbsp;mod.</span>
            <input inputMode="numeric" value={counts[d.id] ?? ""} onChange={(e) => setCounts({ ...counts, [d.id]: e.target.value })} placeholder="0" aria-label={`${d.label}: ile sztuk`} className={fieldClass} />
          </label>
        ))}
        <label className="space-y-1 text-xs text-muted-foreground">
          Zapas [%]
          <input inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} onFocus={(e) => e.target.select()} aria-label="Zapas miejsca [%]" className={fieldClass} />
        </label>
      </div>
      <Chips label="Moduły w rzędzie" options={ROW_OPTIONS} value={perRow} onChange={setPerRow} />
      <Result label="Aparaty zajmą" value={result ? plNum(result.used) : null} unit="mod." testId="calc-board-used" />
      <Result label="Razem z zapasem" value={result ? plNum(result.total) : null} unit="mod." testId="calc-board-total" />
      <Result label={`Rzędy po ${perRow}`} value={result ? plNum(result.rows) : null} unit="" testId="calc-board-rows" />
      <p className="ui-hint">Szerokości typowe, 1 moduł to ok. 18 mm. Ograniczniki przepięć i rozłączniki bywają węższe albo szersze — sprawdź kartę aparatu. Aparat nie dzieli się między rzędy, więc przy pełnych rzędach weź większą obudowę.</p>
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

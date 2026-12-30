import { AIR_TEST_MAX_BAR } from "@/lib/study/pressureTest";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Fragment, useRef, useState, type ComponentType } from "react";
import { Plus, X } from "lucide-react";
import { parseNum, pipeLiters, PIPES, plNum, SLOPE_TYPICAL, slopeDrop, slopeFromDrop, slopeNote, waterTest } from "@/lib/study/calc";
import { convertPressure, EXPANSION, PIPE_THREADS, PRESSURE_LABEL, PRESSURE_SOURCE, PRESSURE_UNITS, thermalExpansionMm, THREADS_SOURCE, type PressureUnit } from "@/lib/study/cheats";
import { CALCULATOR_NAME } from "@/lib/study/calculatorNames";
import { tradePack } from "@/lib/study/trades/registry";
import type { CalculatorId, TradeId } from "@/lib/study/trades/types";
import { Result } from "./CalculatorParts";
import { BoardModulesCalc, CableLengthCalc, CableSizeCalc, HomePowerCalc, LoopCalc, VoltageDropCalc } from "./ElectricCalculators";
import { MyRateCalc } from "./MyRateCalc";

const fieldClass =
  "h-11 w-full min-w-0 rounded-field border border-input bg-background px-3 font-mono text-base tabular-nums outline-hidden focus:ring-2 focus:ring-ring";
/** Wybór w kalkulatorze: wspólna pigułka, ciaśniejsza o 4 px, wybrana z tekstem w akcencie. */
const chip = { type: "button", variant: "chip", size: "chip-md", className: "py-1 text-muted-foreground aria-pressed:text-primary-ink" } as const;

const CALCULATORS: Record<CalculatorId, ComponentType> = {
  slope: SlopeCalc,
  "water-test": WaterTestCalc,
  volume: VolumeCalc,
  expansion: ExpansionCalc,
  pressure: PressureCalc,
  threads: ThreadsCheat,
  "voltage-drop": VoltageDropCalc,
  "cable-size": CableSizeCalc,
  "cable-length": CableLengthCalc,
  "max-loop": LoopCalc,
  "home-power": HomePowerCalc,
  "board-modules": BoardModulesCalc,
};

/**
 * Treść okna kalkulatorów; które i w jakiej kolejności — z paczek branż, każda pod swoim nagłówkiem (przy jednej
 * bez nagłówka). Liczby hydraulika z materiału G-HEAT, reszta to geometria (`lib/study/calc.ts`). Ładowana dopiero przy otwarciu okna — przycisk w `CalculatorsButton.tsx` (P1.2).
 */
export function CalculatorsBody({ trades }: { trades: readonly TradeId[] }) {
  const list = useRef<HTMLDivElement>(null);
  const jump = (id: string) => {
    const el = list.current?.querySelector<HTMLElement>(`[data-calc="${id}"]`);
    el?.scrollIntoView({ block: "start" });
    el?.focus({ preventScroll: true });
  };
  const jumps = [...trades.flatMap((t) => tradePack(t).calculators.map((id) => [id, CALCULATOR_NAME[id]] as const)), ["my-rate", "moja stawka"] as const];
  return (
    <div ref={list} className="space-y-4">
      {/* U2.12: okno ma prawie trzy ekrany telefonu — skróty prowadzą prosto do kalkulatora. */}
      <nav aria-label="Skocz do kalkulatora" className="flex gap-1.5 overflow-x-auto scroll-fade-x scrollbar-none">
        {jumps.map(([id, name]) => (
          <Button key={id} {...chip} className={`${chip.className} shrink-0`} onClick={() => jump(id)}>{name.charAt(0).toUpperCase() + name.slice(1)}</Button>
        ))}
      </nav>
      {trades.map((trade) => {
        const pack = tradePack(trade);
        return (
          <Fragment key={trade}>
            {trades.length > 1 && <h2 className="section-caps pt-2">{pack.label}</h2>}
            {pack.calculators.map((id) => {
              const Calculator = CALCULATORS[id];
              return <div key={id} data-calc={id} tabIndex={-1} className="scroll-mt-4 outline-hidden"><Calculator /></div>;
            })}
          </Fragment>
        );
      })}
      {/* Jedna dla wszystkich branż; średnia GUS z pierwszej, czyli tej, w której się pracuje. */}
      <div data-calc="my-rate" tabIndex={-1} className="scroll-mt-4 outline-hidden"><MyRateCalc trade={trades[0]} /></div>
    </div>
  );
}

function SlopeCalc() {
  const [mode, setMode] = useState<"drop" | "slope">("drop");
  const [length, setLength] = useState("");
  const [slope, setSlope] = useState("2");
  const [drop, setDrop] = useState("");
  const L = parseNum(length);
  const s = parseNum(slope);
  const d = parseNum(drop);
  const dropCm = mode === "drop" && L !== null && s !== null ? slopeDrop(L, s) : null;
  const pct = mode === "slope" && L !== null && d !== null ? slopeFromDrop(L, d) : null;
  const shown = mode === "drop" ? s : pct;
  const note = shown !== null ? slopeNote(shown) : null;

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Spadek kanalizacji">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Spadek kanalizacji</h3>
        <div className="flex gap-1" role="group" aria-label="Co liczysz">
          {(["drop", "slope"] as const).map((m) => (
            <Button key={m} {...chip} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === "drop" ? "Różnica wysokości" : "Spadek w %"}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs text-muted-foreground">
          Długość [m]
          <input inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} placeholder="np. 8" className={fieldClass} />
        </label>
        {mode === "drop" ? (
          <label className="space-y-1 text-xs text-muted-foreground">
            Spadek [%]
            <input inputMode="decimal" value={slope} onChange={(e) => setSlope(e.target.value)} className={fieldClass} />
          </label>
        ) : (
          <label className="space-y-1 text-xs text-muted-foreground">
            Różnica wysokości [cm]
            <input inputMode="decimal" value={drop} onChange={(e) => setDrop(e.target.value)} placeholder="np. 20" className={fieldClass} />
          </label>
        )}
      </div>
      {mode === "drop" && (
        <div className="flex gap-1.5" role="group" aria-label="Szybki spadek">
          {["2", "2,5", "3"].map((v) => (
            <Button key={v} {...chip} aria-pressed={slope === v} onClick={() => setSlope(v)}>
              {v}%
            </Button>
          ))}
        </div>
      )}
      {mode === "drop"
        ? <Result label="Różnica wysokości" value={dropCm !== null ? plNum(dropCm) : null} unit="cm" testId="calc-slope-result" />
        : <Result label="Spadek" value={pct !== null ? plNum(pct, 2) : null} unit="%" testId="calc-slope-result" />}
      {note && (
        <p className="text-xs text-warning-ink" role="note">
          {note === "low" ? "Mniej niż" : "Więcej niż"} typowe {SLOPE_TYPICAL[0]}–{SLOPE_TYPICAL[1]}% — sprawdź wymagany spadek dla tej średnicy.
        </p>
      )}
      <p className="ui-hint">1% = 1 cm na każdy metr. Za mały spadek — zaleganie; za duży — odrywanie wody.</p>
    </section>
  );
}

function WaterTestCalc() {
  const [working, setWorking] = useState("");
  const w = parseNum(working);
  const t = w !== null && w > 0 ? waterTest(w) : null;
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Próba wodna">
      <h3 className="font-semibold">Próba wodna</h3>
      <label className="block space-y-1 text-xs text-muted-foreground">
        Ciśnienie robocze [bar]
        <input inputMode="decimal" value={working} onChange={(e) => setWorking(e.target.value)} placeholder="np. 4" className={fieldClass} />
      </label>
      <Result label="Ciśnienie próbne (1,5 × robocze)" value={t ? plNum(t.testBar) : null} unit="bar" testId="calc-test-result" />
      <Result label="Manometr — zakres co najmniej" value={t ? plNum(t.gaugeMinBar) : null} unit="bar" testId="calc-gauge-result" />
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Manometr z podziałką 0,1 bar, w najniższym punkcie; przed próbą odłącz armaturę i odpowietrz.</li>
        <li>Powietrzem najwyżej {AIR_TEST_MAX_BAR} bar, wyższe ciśnienie tylko wodą.</li>
        <li>Pierwszeństwo ma ciśnienie z projektu i z karty systemu rur.</li>
      </ul>
    </section>
  );
}

interface Row { id: number; pipe: string; inner: string; length: string }

function VolumeCalc() {
  const [rows, setRows] = useState<Row[]>([{ id: 1, pipe: PIPES[0].id, inner: "", length: "" }]);
  const patch = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const inner = (r: Row) => (r.pipe === "custom" ? parseNum(r.inner) : PIPES.find((p) => p.id === r.pipe)?.innerMm ?? null);
  const liters = rows.map((r) => { const d = inner(r); const L = parseNum(r.length); return d !== null && L !== null ? pipeLiters(d, L) : null; });
  const total = liters.some((v) => v !== null) ? liters.reduce<number>((a, v) => a + (v ?? 0), 0) : null;

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Pojemność instalacji">
      <h3 className="font-semibold">Pojemność instalacji</h3>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
            <label className="space-y-1 text-xs text-muted-foreground">
              Rura {i + 1}
              <Select value={r.pipe} onChange={(e) => patch(r.id, { pipe: e.target.value })} className="h-11 w-full text-base" aria-label={`Rura ${i + 1}`}>
                {/* Krótko — na telefonie pole ma ~165 px; „wewn.” jest w podpisie pod kalkulatorem. */}
                {PIPES.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.innerMm} mm</option>)}
                <option value="custom">Inna rura</option>
              </Select>
            </label>
            {r.pipe === "custom" ? (
              <label className="space-y-1 text-xs text-muted-foreground">
                Wewn. [mm] / długość [m]
                <span className="flex gap-1">
                  <input inputMode="decimal" value={r.inner} onChange={(e) => patch(r.id, { inner: e.target.value })} aria-label={`Rura ${i + 1}: średnica wewnętrzna`} className={fieldClass} />
                  <input inputMode="decimal" value={r.length} onChange={(e) => patch(r.id, { length: e.target.value })} aria-label={`Rura ${i + 1}: długość`} className={fieldClass} />
                </span>
              </label>
            ) : (
              <label className="space-y-1 text-xs text-muted-foreground">
                Długość [m]
                <input inputMode="decimal" value={r.length} onChange={(e) => patch(r.id, { length: e.target.value })} aria-label={`Rura ${i + 1}: długość`} className={fieldClass} />
              </label>
            )}
            <Button
              type="button"
              onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.id !== r.id) : rs))}
              disabled={rows.length === 1}
              aria-label={`Usuń rurę ${i + 1}`}
              variant="ghost" size="icon" className="size-11 text-muted-foreground"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        onClick={() => setRows((rs) => [...rs, { id: Math.max(...rs.map((x) => x.id)) + 1, pipe: PIPES[0].id, inner: "", length: "" }])}
        disabled={rows.length >= 8}
        variant="chip" size="chip-md" className="text-muted-foreground"
      >
        <Plus className="size-4" aria-hidden />Kolejny odcinek
      </Button>
      <Result label="Razem" value={total !== null ? plNum(total, total < 10 ? 2 : 1) : null} unit="l" testId="calc-volume-total" />
      <p className="ui-hint">Ile wody wejdzie przy napełnianiu i płukaniu. Średnica wewnętrzna = zewnętrzna − 2 × ścianka.</p>
    </section>
  );
}

function ExpansionCalc() {
  const [material, setMaterial] = useState(EXPANSION[0].id);
  const [alpha, setAlpha] = useState(plNum(EXPANSION[0].mmPerMK, 3));
  const [length, setLength] = useState("");
  const [delta, setDelta] = useState("");
  const m = EXPANSION.find((x) => x.id === material) ?? EXPANSION[0];
  const a = parseNum(alpha);
  const L = parseNum(length);
  const dT = parseNum(delta);
  const mm = a !== null && L !== null && dT !== null ? thermalExpansionMm(a, L, dT) : null;

  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Wydłużenie cieplne">
      <h3 className="font-semibold">Wydłużenie cieplne</h3>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Materiał rury">
        {EXPANSION.map((x) => (
          <Button key={x.id} {...chip} aria-pressed={material === x.id} onClick={() => { setMaterial(x.id); setAlpha(plNum(x.mmPerMK, 3)); }}>
            {x.label}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1 text-xs text-muted-foreground">
          Długość [m]
          <input inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} placeholder="np. 10" className={fieldClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Różnica temp. [K]
          <input inputMode="decimal" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="np. 50" className={fieldClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          α [mm/(m·K)]
          <input inputMode="decimal" value={alpha} onChange={(e) => setAlpha(e.target.value)} className={fieldClass} />
        </label>
      </div>
      <Result label="Wydłużenie" value={mm !== null ? plNum(mm, mm < 10 ? 1 : 0) : null} unit="mm" testId="calc-expansion-result" />
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        <li>Różnica temperatur: między montażem a pracą (np. montaż 20 °C, ciepła woda 70 °C → 50 K).</li>
        <li>Wydłużenie przejmuje ramię elastyczne, kompensator U albo pętla; punkty stałe i przesuwne rozmieść wg karty systemu.</li>
        <li>α: wartość typowa ({m.source}) — sprawdź w karcie swojego systemu i popraw pole, jeśli inna.</li>
      </ul>
    </section>
  );
}

function PressureCalc() {
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<PressureUnit>("bar");
  const v = parseNum(value);
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Jednostki ciśnienia">
      <h3 className="font-semibold">Jednostki ciśnienia</h3>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <label className="space-y-1 text-xs text-muted-foreground">
          Ciśnienie
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="np. 6" className={fieldClass} />
        </label>
        <Select value={unit} onChange={(e) => setUnit(e.target.value as PressureUnit)} aria-label="Jednostka" className="h-11 text-base">
          {PRESSURE_UNITS.map((u) => <option key={u} value={u}>{PRESSURE_LABEL[u]}</option>)}
        </Select>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-field bg-muted/50 px-3 py-2 sm:grid-cols-4" data-testid="calc-pressure-result">
        {PRESSURE_UNITS.filter((u) => u !== unit).map((u) => {
          const out = v !== null ? convertPressure(v, unit, u) : null;
          return (
            <div key={u} className="flex items-baseline justify-between gap-1.5">
              <dt className="text-xs text-muted-foreground">{PRESSURE_LABEL[u]}</dt>
              <dd className="font-mono text-sm font-semibold tabular-nums">{out !== null ? plNum(out, out !== 0 && Math.abs(out) < 1 ? 3 : out < 100 ? 2 : 0) : "—"}</dd>
            </div>
          );
        })}
      </dl>
      <p className="ui-hint">{PRESSURE_SOURCE}</p>
    </section>
  );
}

function ThreadsCheat() {
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label="Gwinty rurowe">
      <h3 className="font-semibold">Gwinty rurowe: cale, DN, mm</h3>
      <table className="w-full text-sm" data-testid="calc-threads">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="py-1 font-normal">Cale</th>
            <th scope="col" className="py-1 font-normal">DN</th>
            <th scope="col" className="py-1 text-right font-normal">Gwint zewn. [mm]</th>
            <th scope="col" className="py-1 text-right font-normal">Zwoje/cal</th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {PIPE_THREADS.map((t) => (
            <tr key={t.inch} className="border-t border-border/60">
              <th scope="row" className="py-1 text-left font-semibold">{t.inch}″</th>
              <td className="py-1">{t.dn}</td>
              <td className="py-1 text-right">{plNum(t.majorMm, 2)}</td>
              <td className="py-1 text-right">{t.tpi}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ui-hint">{THREADS_SOURCE}</p>
    </section>
  );
}

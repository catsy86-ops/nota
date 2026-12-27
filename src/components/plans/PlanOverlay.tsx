import { memo } from "react";
import { lengthLabel, measureRoute } from "@/lib/plans/geometry";
import type { DetectedSymbol, DetectedText, MeasureShape, PipeRoute, PlanCalibration, PlanMark, PlanPoint, SymbolType } from "@/lib/plans/model";
import { formatMeasure, measure } from "@/lib/plans/measure";
import { cloudPath, MARK_COLOR_VAR } from "@/lib/plans/marks";
import type { PinFaultState } from "@/lib/study/faults";
import type { SnapResult } from "@/lib/plans/snap";
import { shortCable } from "@/lib/plans/summary";
import { symbolSystem, SYSTEM_META } from "@/lib/plans/systems";

/** Grubości i promienie w pikselach EKRANU — dzielone przez skalę, żeby nie rosły z zoomem. */
const ROUTE_W = 3.5;
const HALO_W = 9;
const HANDLE_R = 7;
const LABEL_PX = 12;

const points = (pts: readonly number[]) => {
  const out: string[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) out.push(`${pts[i]},${pts[i + 1]}`);
  return out.join(" ");
};

/** Środek polilinii po długości — tam stoi etykieta z długością. */
function midpoint(pts: readonly number[]): PlanPoint {
  let total = 0;
  for (let i = 2; i < pts.length; i += 2) total += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  let left = total / 2;
  for (let i = 2; i < pts.length; i += 2) {
    const seg = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (seg >= left && seg > 0) { const t = left / seg; return { x: pts[i - 2] + (pts[i] - pts[i - 2]) * t, y: pts[i - 1] + (pts[i + 1] - pts[i - 1]) * t }; }
    left -= seg;
  }
  return { x: pts[0], y: pts[1] };
}

function Label({ at, text, color, scale }: { at: PlanPoint; text: string; color: string; scale: number }) {
  const fs = LABEL_PX / scale;
  const w = (text.length * 0.6 + 0.8) * fs;
  return (
    <g transform={`translate(${at.x} ${at.y})`} pointerEvents="none">
      <rect x={-w / 2} y={-fs * 0.8 - 6 / scale} width={w} height={fs * 1.3} rx={3 / scale} fill="#ffffff" fillOpacity={0.92} stroke={color} strokeWidth={1 / scale} />
      <text y={-6 / scale} textAnchor="middle" fontSize={fs} fontFamily="'JetBrains Mono', ui-monospace, monospace" fill="#111827">{text}</text>
    </g>
  );
}

interface Props {
  scale: number;
  routes: readonly PipeRoute[];
  mpp: number | null;
  selectedId: string | null;
  /** Rysowana trasa (punkty) i podgląd następnego odcinka do kursora. */
  draft: readonly number[] | null;
  hover: PlanPoint | null;
  draftSystem: PipeRoute["system"];
  calibration: PlanCalibration | null;
  /** Punkty nowej kalibracji (0–2). */
  calDraft: readonly PlanPoint[];
  showHandles: boolean;
  /** Zatwierdzone opisy (ramka ciągła) i propozycje OCR (przerywana). */
  texts: readonly DetectedText[];
  proposals: readonly { id: string; box: readonly [number, number, number, number] }[];
  focusId: string | null;
  /** Propozycje tras z obrazu (cienka przerywana w kolorze z pipety). */
  routeProposals: readonly { id: string; pts: readonly number[] }[];
  proposalColor: string | null;
  symbols: readonly DetectedSymbol[];
  selectedSymbolId: string | null;
  /** Propozycje kolan i trójników (przerywane, bez wypełnienia). */
  fittings: readonly { id: string; type: SymbolType; x: number; y: number; system: PipeRoute["system"] }[];
  /** Trasy i symbole podświetlone z wiersza zestawienia. */
  highlightIds: readonly string[] | null;
  /** Trafienia „Szukaj na planie” (P3) — ramki w kolorze akcentu, wybrane wypełnione. */
  hits?: readonly { id: string; box: readonly [number, number, number, number] }[];
  hitId?: string | null;
  /** Zapisane znaczniki (P4: pomiary) i szkic pomiaru z celownikiem przyciągania. */
  marks?: readonly PlanMark[];
  measureDraft?: { shape: MeasureShape; pts: readonly number[] } | null;
  aim?: SnapResult | null;
  /** P5: widoczność znaczników, zaznaczony znacznik i punkty stawianego znacznika. */
  showMarks?: boolean;
  selectedMarkId?: string | null;
  /** PL1: stan usterki po id wpisu — znak w pinezce, żeby stan nie wisiał tylko na kolorze. */
  pinStates?: ReadonlyMap<string, PinFaultState>;
  markDraft?: { type: PlanMark["type"]; pts: readonly number[] } | null;
  /** Różnica wektorowa wersji (P7): dodane (zielone) i usunięte (czerwone) odcinki w pikselach obrazu. */
  diff?: { added: Float32Array; removed: Float32Array } | null;
}

/** Nakładka SVG w układzie oryginału: trasy, szkic, kalibracja, uchwyty zaznaczonej trasy. */
export const PlanOverlay = memo(function PlanOverlay({ scale, routes, mpp, selectedId, draft, hover, draftSystem, calibration, calDraft, showHandles, texts, proposals, focusId, routeProposals, proposalColor, symbols, selectedSymbolId, fittings, highlightIds, hits, hitId, marks, measureDraft, aim, showMarks = true, selectedMarkId, pinStates, markDraft, diff }: Props) {
  const k = 1 / scale;
  const selected = routes.find((r) => r.id === selectedId) ?? null;
  const draftColor = SYSTEM_META[draftSystem].color;
  const cal = calDraft.length > 0 ? calDraft : calibration ? [calibration.a, calibration.b] : [];

  return (
    <g data-testid="plan-overlay">
      {diff && (
        <g pointerEvents="none" data-testid="plan-diff" data-added={diff.added.length / 4} data-removed={diff.removed.length / 4}>
          <path d={segPath(diff.removed)} stroke="var(--destructive)" strokeWidth={2.5 * k} strokeLinecap="round" fill="none" />
          <path d={segPath(diff.added)} stroke="var(--success)" strokeWidth={2.5 * k} strokeLinecap="round" fill="none" />
        </g>
      )}
      <g pointerEvents="none" data-testid="plan-text-boxes">
        {[...texts.map((t) => ({ id: t.id, box: t.box, dashed: false })), ...proposals.map((p) => ({ id: p.id, box: p.box, dashed: true }))].map((t) => (
          <rect key={t.id} x={t.box[0] - 2 * k} y={t.box[1] - 2 * k} width={t.box[2] + 4 * k} height={t.box[3] + 4 * k} rx={2 * k}
            fill={t.id === focusId ? "#d97706" : "none"} fillOpacity={0.18} stroke="#d97706" strokeWidth={(t.id === focusId ? 2.5 : 1.5) * k}
            strokeDasharray={t.dashed ? `${4 * k} ${3 * k}` : undefined} />
        ))}
      </g>
      {hits && hits.length > 0 && (
        <g pointerEvents="none" data-testid="plan-search-hits">
          {hits.map((h) => (
            <rect key={h.id} x={h.box[0] - 3 * k} y={h.box[1] - 3 * k} width={h.box[2] + 6 * k} height={h.box[3] + 6 * k} rx={2 * k}
              fill="var(--primary)" fillOpacity={h.id === hitId ? 0.22 : 0} stroke="var(--primary)" strokeWidth={(h.id === hitId ? 3 : 1.5) * k} />
          ))}
        </g>
      )}
      {routes.map((r) => {
        const color = SYSTEM_META[r.system].color;
        const isSel = r.id === selectedId || !!highlightIds?.includes(r.id);
        return (
          <g key={r.id} data-route={r.id}>
            {isSel && <polyline points={points(r.pts)} fill="none" stroke={color} strokeOpacity={0.25} strokeWidth={HALO_W * k} strokeLinecap="round" strokeLinejoin="round" />}
            <polyline
              points={points(r.pts)} fill="none" stroke={color} strokeWidth={(isSel ? ROUTE_W + 1 : ROUTE_W) * k}
              strokeLinecap="round" strokeLinejoin="round"
              // Niezatwierdzona propozycja (z automatyki) — przerywana.
              strokeDasharray={r.verified ? undefined : `${8 * k} ${5 * k}`}
            />
          </g>
        );
      })}
      {routes.map((r) => (
        <Label key={`l-${r.id}`} at={midpoint(r.pts)} scale={scale} color={SYSTEM_META[r.system].color}
          text={`${r.cable ? `${shortCable(r.cable)} · ` : ""}${r.diameterMm ? `Ø${String(r.diameterMm).replace(".", ",")} · ` : ""}${lengthLabel(measureRoute(r, mpp)).replace(" (bez skali)", "")}`} />
      ))}

      {routeProposals.length > 0 && (
        <g pointerEvents="none" data-testid="plan-route-proposals">
          {routeProposals.map((p) => (
            <g key={p.id}>
              {p.id === focusId && <polyline points={points(p.pts)} fill="none" stroke="#d97706" strokeOpacity={0.35} strokeWidth={HALO_W * k} strokeLinecap="round" strokeLinejoin="round" />}
              <polyline points={points(p.pts)} fill="none" stroke={proposalColor ?? "#d97706"} strokeWidth={2.5 * k}
                strokeDasharray={`${3 * k} ${3 * k}`} strokeLinecap="round" strokeLinejoin="round" />
              <polyline points={points(p.pts)} fill="none" stroke="#111827" strokeOpacity={0.6} strokeWidth={1 * k} strokeDasharray={`${3 * k} ${3 * k}`} strokeDashoffset={3 * k} />
            </g>
          ))}
        </g>
      )}

      <g data-testid="plan-symbols-layer">
        {symbols.map((s) => (
          <SymbolMark key={s.id} type={s.type} x={s.x} y={s.y} k={k} color={symbolColor(s)}
            dashed={!s.verified} selected={s.id === selectedSymbolId || !!highlightIds?.includes(s.id)} focused={s.id === focusId} />
        ))}
        {fittings.map((f) => (
          <SymbolMark key={f.id} type={f.type} x={f.x} y={f.y} k={k} color={SYSTEM_META[f.system].color} dashed proposal focused={f.id === focusId} />
        ))}
      </g>

      {selected && showHandles && toPairs(selected.pts).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={HANDLE_R * k} fill="#ffffff" stroke={SYSTEM_META[selected.system].color} strokeWidth={2.5 * k} data-handle={i} />
      ))}

      {draft && draft.length >= 2 && (
        <g pointerEvents="none" data-testid="plan-draft">
          <polyline points={points(draft)} fill="none" stroke={draftColor} strokeWidth={ROUTE_W * k} strokeLinecap="round" strokeLinejoin="round" />
          {hover && <line x1={draft[draft.length - 2]} y1={draft[draft.length - 1]} x2={hover.x} y2={hover.y} stroke={draftColor} strokeWidth={2 * k} strokeDasharray={`${6 * k} ${4 * k}`} />}
          {toPairs(draft).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={4 * k} fill={draftColor} />)}
        </g>
      )}

      {showMarks && marks && marks.some((m) => m.type === "measure") && (
        <g pointerEvents="none" data-testid="plan-measures">
          {marks.filter((m) => m.type === "measure").map((m) => <MeasureShapeMark key={m.id} shape={m.shape ?? "length"} pts={m.pts} k={k} scale={scale} mpp={mpp} />)}
        </g>
      )}
      {showMarks && marks && marks.some((m) => m.type !== "measure") && (
        <g pointerEvents="none" data-testid="plan-marks">
          {marks.filter((m) => m.type !== "measure").map((m) => <MarkShape key={m.id} mark={m} k={k} scale={scale} selected={m.id === selectedMarkId} state={m.entryId ? pinStates?.get(m.entryId) : undefined} />)}
        </g>
      )}
      {markDraft && markDraft.pts.length >= 2 && (
        <g pointerEvents="none" data-testid="plan-mark-draft">
          {toPairs(markDraft.pts).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={5 * k} fill="none" stroke={MEASURE} strokeWidth={2 * k} strokeDasharray={`${3 * k} ${2 * k}`} />)}
        </g>
      )}
      {measureDraft && (
        <g pointerEvents="none" data-testid="plan-measure-draft">
          <MeasureShapeMark shape={measureDraft.shape} pts={measureDraft.pts} k={k} scale={scale} mpp={mpp} draft />
          {aim && measureDraft.pts.length >= 2 && (
            <line x1={measureDraft.pts[measureDraft.pts.length - 2]} y1={measureDraft.pts[measureDraft.pts.length - 1]} x2={aim.x} y2={aim.y}
              stroke={MEASURE} strokeWidth={1.5 * k} strokeDasharray={`${5 * k} ${4 * k}`} />
          )}
          {aim && <AimMark aim={aim} k={k} />}
        </g>
      )}

      {cal.length > 0 && (
        <g pointerEvents="none" data-testid="plan-calibration">
          {cal.length === 2 && <line x1={cal[0].x} y1={cal[0].y} x2={cal[1].x} y2={cal[1].y} stroke="#111827" strokeWidth={2 * k} strokeDasharray={`${10 * k} ${4 * k}`} />}
          {cal.map((p, i) => (
            <g key={i} transform={`translate(${p.x} ${p.y})`}>
              <circle r={8 * k} fill="none" stroke="#111827" strokeWidth={2 * k} />
              <line x1={-12 * k} x2={12 * k} stroke="#111827" strokeWidth={1.5 * k} />
              <line y1={-12 * k} y2={12 * k} stroke="#111827" strokeWidth={1.5 * k} />
            </g>
          ))}
          {cal.length === 2 && calibration && calDraft.length === 0 && (
            <Label at={{ x: (cal[0].x + cal[1].x) / 2, y: (cal[0].y + cal[1].y) / 2 }} scale={scale} color="#111827"
              text={`${calibration.meters.toLocaleString("pl-PL", { maximumFractionDigits: 3 })} m`} />
          )}
        </g>
      )}
    </g>
  );
});

/** Ścieżka SVG z odcinków `[x1, y1, x2, y2, …]` — najwyżej 20 000 odcinków (różnica gęstego rysunku). */
function segPath(s: Float32Array): string {
  const parts: string[] = [];
  for (let i = 0; i < Math.min(s.length, 80_000); i += 4) parts.push(`M${s[i]} ${s[i + 1]}L${s[i + 2]} ${s[i + 3]}`);
  return parts.join("");
}

/** Kolor pomiarów — akcent motywu (nie hex, `designTokens.test.ts`). */
const MEASURE = "var(--primary)";

/** Pomiar: linia (pole — zamknięty wielokąt z wypełnieniem), punkty i wynik przy ostatnim punkcie. */
function MeasureShapeMark({ shape, pts, k, scale, mpp, draft }: { shape: MeasureShape; pts: readonly number[]; k: number; scale: number; mpp: number | null; draft?: boolean }) {
  if (pts.length < 2) return null;
  const n = pts.length / 2;
  const ready = n >= (shape === "area" || shape === "angle" ? 3 : 2);
  const at = shape === "angle" && n >= 2 ? { x: pts[2], y: pts[3] } : { x: pts[pts.length - 2], y: pts[pts.length - 1] };
  return (
    <g data-measure={shape}>
      {shape === "area" && n >= 3
        ? <polygon points={points(pts)} fill={MEASURE} fillOpacity={0.12} stroke={MEASURE} strokeWidth={2 * k} strokeDasharray={draft ? `${6 * k} ${3 * k}` : undefined} />
        : <polyline points={points(pts)} fill="none" stroke={MEASURE} strokeWidth={2 * k} strokeDasharray={draft ? `${6 * k} ${3 * k}` : undefined} strokeLinejoin="round" />}
      {toPairs(pts).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={3.5 * k} fill={MEASURE} />)}
      {ready && <Label at={at} scale={scale} color={MEASURE} text={formatMeasure(shape, measure(shape, pts), mpp)} />}
    </g>
  );
}

/** Znak w pinezce: kropka (do naprawy), wykrzyknik (po terminie), trzy kropki (w naprawie), lupa (do sprawdzenia), ptaszek. */
const PIN_SIGN: Record<PinFaultState, string> = {
  open: "M0 0 L0 0",
  overdue: "M0 -3.2 L0 0.6 M0 3 L0 3",
  fixing: "M-2.8 0 L-2.8 0 M0 0 L0 0 M2.8 0 L2.8 0",
  check: "M-2.6 -0.6 A2 2 0 1 1 1.4 -0.6 A2 2 0 1 1 -2.6 -0.6 M1 1 L2.8 2.8",
  fixed: "M-2.8 0.2 L-0.8 2.2 L2.8 -2",
};

/** Znacznik P5: pinezka (kropla z kółkiem), chmurka, strzałka z grotem albo tekst; zaznaczony ma poświatę. */
function MarkShape({ mark, k, scale, selected, state }: { mark: PlanMark; k: number; scale: number; selected: boolean; state?: PinFaultState }) {
  const color = `var(${MARK_COLOR_VAR[mark.color ?? "primary"]})`;
  const [x1, y1, x2 = x1, y2 = y1] = mark.pts;
  const halo = selected ? { filter: "drop-shadow(0 0 3px var(--ring))" } : undefined;
  if (mark.type === "pin") {
    const s = 1.6 * k;
    return (
      <g transform={`translate(${x1} ${y1}) scale(${s})`} data-mark="pin" data-mark-color={mark.color ?? "primary"} data-entry={mark.entryId ? "1" : undefined} data-state={state} style={halo}>
        <path d="M0 0 C-3 -6 -10 -10 -10 -17 A10 10 0 1 1 10 -17 C10 -10 3 -6 0 0 Z" fill={color} stroke="var(--card)" strokeWidth={1.5} />
        <circle cy={-17} r={state ? 6 : mark.entryId ? 4.5 : 3.5} fill="var(--card)" />
        {state && <path d={PIN_SIGN[state]} transform="translate(0 -17)" fill="none" stroke="var(--foreground)" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
      </g>
    );
  }
  if (mark.type === "cloud") {
    return <path d={cloudPath(x1, y1, x2, y2, 14 * k)} fill={color} fillOpacity={0.08} stroke={color} strokeWidth={2.5 * k} data-mark="cloud" style={halo} />;
  }
  if (mark.type === "arrow") {
    const a = Math.atan2(y2 - y1, x2 - x1), h = 14 * k;
    const head = `${x2},${y2} ${x2 - h * Math.cos(a - 0.45)},${y2 - h * Math.sin(a - 0.45)} ${x2 - h * Math.cos(a + 0.45)},${y2 - h * Math.sin(a + 0.45)}`;
    return (
      <g data-mark="arrow" style={halo}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={3 * k} strokeLinecap="round" />
        <polygon points={head} fill={color} />
      </g>
    );
  }
  return <g data-mark="text" style={halo}><Label at={{ x: x1, y: y1 }} scale={scale} color={color} text={mark.text ?? ""} /></g>;
}

/** Celownik przyciągania: kwadrat — koniec, trójkąt — środek, krzyżyk — przecięcie, kółko — na linii, romb — kierunek. */
function AimMark({ aim, k }: { aim: SnapResult; k: number }) {
  const r = 7 * k;
  const common = { fill: "none", stroke: MEASURE, strokeWidth: 2 * k };
  return (
    <g transform={`translate(${aim.x} ${aim.y})`} data-aim={aim.kind}>
      {aim.kind === "end" && <rect x={-r} y={-r} width={2 * r} height={2 * r} {...common} />}
      {aim.kind === "mid" && <polygon points={`0,${-r} ${r},${r} ${-r},${r}`} {...common} />}
      {aim.kind === "intersection" && <><line x1={-r} y1={-r} x2={r} y2={r} {...common} /><line x1={-r} y1={r} x2={r} y2={-r} {...common} /></>}
      {aim.kind === "nearest" && <circle r={r} {...common} />}
      {aim.kind === "angle" && <polygon points={`0,${-r} ${r},0 0,${r} ${-r},0`} {...common} />}
      <circle r={1.5 * k} fill={MEASURE} />
    </g>
  );
}

function toPairs(pts: readonly number[]): PlanPoint[] {
  const out: PlanPoint[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) out.push({ x: pts[i], y: pts[i + 1] });
  return out;
}

const symbolColor = (s: DetectedSymbol) => { const system = symbolSystem(s); return system ? SYSTEM_META[system].color : "#4b5563"; };

/** Litera symbolu na planie (krótka, czytelna przy małej skali). */
const SYMBOL_LETTER: Record<SymbolType, string> = { outlet: "P", valve: "Z", manifold: "R", elbow: "K", tee: "T", riser: "Pn",
  socket: "G", socketDouble: "2G", socketIp44: "IP", socket400: "3F", socketRj45: "RJ", switch: "W", switchDouble: "2W", switchStair: "WS",
  light: "O", motion: "C", junction: "Pu", board: "RG", charger: "EV", other: "?" };

function SymbolMark({ type, x, y, k, color, dashed, selected, focused, proposal }: {
  type: SymbolType; x: number; y: number; k: number; color: string; dashed?: boolean; selected?: boolean; focused?: boolean; proposal?: boolean;
}) {
  const r = 9 * k;
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none" data-symbol={type}>
      {(selected || focused) && <circle r={r + 5 * k} fill={color} fillOpacity={0.22} />}
      <circle r={r} fill={proposal ? "#fffbeb" : "#ffffff"} stroke={color} strokeWidth={(selected ? 3 : 2) * k} strokeDasharray={dashed ? `${3 * k} ${2 * k}` : undefined} />
      <text textAnchor="middle" dominantBaseline="central" fontSize={(SYMBOL_LETTER[type].length > 1 ? 8 : 10) * k} fontWeight={700}
        fontFamily="'JetBrains Mono', ui-monospace, monospace" fill="#111827">{SYMBOL_LETTER[type]}</text>
    </g>
  );
}

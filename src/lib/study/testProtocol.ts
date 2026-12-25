import type { PressureTest } from "./pressureTest";
import { readingsLine, testVerdict } from "./pressureTest";

/**
 * P3.1 / P3.2 Protokół próby szczelności z wpisu z próbą (minutnik B3.1): instalacja wodociągowa, c.o., kanalizacja
 * albo gazowa. Woda, c.o. i kanalizacja — wartości z protokołu wpisu (ciśnienie początkowe i końcowe, czas, spadek,
 * wynik). Gaz (decyzja PB-5) — tylko formularz: przepisane wartości, bez spadku i bez wyniku, z pustym miejscem na wynik
 * wpisywany przez osobę z uprawnieniami. Czysta funkcja; PDF składa `testProtocolPdf.ts`.
 */

export type TestSystem = "woda" | "co" | "kan" | "gaz";
export const TEST_SYSTEMS: readonly TestSystem[] = ["woda", "co", "kan", "gaz"];
export const TEST_SYSTEM_LABEL: Record<TestSystem, string> = { woda: "Woda", co: "C.o.", kan: "Kanalizacja", gaz: "Gaz" };
const SYSTEM_TITLE: Record<TestSystem, string> = {
  woda: "instalacji wodociągowej",
  co: "instalacji centralnego ogrzewania",
  kan: "instalacji kanalizacyjnej",
  gaz: "instalacji gazowej",
};

export const GAS_NOTICE = "Formularz bez obliczeń: aplikacja nie ocenia próby instalacji gazowej. Wynik wpisuje i potwierdza podpisem osoba z uprawnieniami.";
export const SIGNER_MAX = 60;

/** Instalacja domyślna z medium próby: zalanie → kanalizacja, reszta → woda. */
export const defaultSystem = (t: Pick<PressureTest, "medium">): TestSystem => (t.medium === "sewer" ? "kan" : "woda");

export const isTestSystem = (v: unknown): v is TestSystem => typeof v === "string" && (TEST_SYSTEMS as readonly string[]).includes(v);

export interface TestProtocol {
  title: string;
  system: TestSystem;
  site: string;
  address?: string;
  investor?: string;
  /** Data wpisu z próbą (ms). */
  at: number;
  medium: string;
  /** Wiersze „etykieta: wartość” do tabeli protokołu (puste wartości = do wpisania ręcznie). */
  rows: [string, string][];
  readings: string;
  /** Wynik do druku, puste miejsce, gdy nikt go nie wybrał; `null` przy gazie (wpisuje uprawniony). */
  result: string | null;
  notes: string;
  /** Zdjęcie manometru (klucz w `imageStore`). */
  photo?: string;
  signer?: string;
  signedAt?: number;
  signature?: string;
  notice?: string;
}

const pl = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const MEDIUM_LABEL: Record<PressureTest["medium"], string> = { air: "powietrze", water: "woda", sewer: "woda (zalanie)" };
const BLANK = "________";

/** Ciśnienie początkowe i końcowe: z odczytów minutnika, a bez nich — z ciśnienia próbnego i spadku. */
export function testPressures(t: PressureTest): { start: number | null; end: number | null } {
  const r = t.readings ?? [];
  const start = r[0]?.bar ?? t.bar;
  const end = r.length >= 2 ? r[r.length - 1].bar : start !== null && t.drop !== null ? Math.max(0, start - t.drop) : null;
  return { start, end };
}

export function buildTestProtocol(
  entry: { at: number; text: string; test: PressureTest; testSystem?: TestSystem; testPhoto?: string; testSigner?: string; testSigned?: number; testSignature?: string },
  site: { name: string; address?: string; investor?: string },
): TestProtocol {
  const t = entry.test;
  const system = entry.testSystem ?? defaultSystem(t);
  const gas = system === "gaz";
  const sewer = t.medium === "sewer";
  const { start, end } = testPressures(t);
  const verdict = testVerdict(t, system);
  const val = (v: number | null, unit: string) => (v === null ? BLANK : `${pl(v)} ${unit}`);
  const rows: [string, string][] = sewer
    ? [["Czas obserwacji", val(t.minutes, "min")]]
    : [
        ["Ciśnienie początkowe", val(start, "bar")],
        ["Ciśnienie końcowe", val(end, "bar")],
        ["Czas próby", val(t.minutes, "min")],
        ...(gas ? [] : [["Spadek ciśnienia", val(t.drop, "bar")] as [string, string]]),
      ];
  return {
    title: `Protokół z próby szczelności ${SYSTEM_TITLE[system]}`,
    system,
    site: site.name,
    ...(site.address ? { address: site.address } : {}),
    ...(site.investor ? { investor: site.investor } : {}),
    at: entry.at,
    medium: MEDIUM_LABEL[t.medium],
    rows,
    readings: gas ? "" : readingsLine(t),
    result: gas ? null : (verdict ? `instalacja ${verdict}` : BLANK),
    notes: entry.text.trim(),
    ...(entry.testPhoto ? { photo: entry.testPhoto } : {}),
    ...(entry.testSigner ? { signer: entry.testSigner } : {}),
    ...(entry.testSigned !== undefined ? { signedAt: entry.testSigned } : {}),
    ...(entry.testSignature ? { signature: entry.testSignature } : {}),
    ...(gas ? { notice: GAS_NOTICE } : {}),
  };
}

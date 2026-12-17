import { fold } from "@/lib/fold";
import type { DetectedText } from "./model";

/**
 * „Szukaj na planie” (P3 planu końcowego): tekst strony PDF i opisy z OCR zapisane w analizie. Bez ogonków i wielkości
 * liter; „Ø”, „fi” i „φ” to ten sam znak średnicy, a spacje się nie liczą („Ø 20” znajdzie „Ø20”).
 */
export interface PlanHit {
  id: string;
  text: string;
  box: [number, number, number, number];
  from: "pdf" | "ocr";
}

/** Najwięcej trafień na liście — dalej użytkownik zawęża zapytanie. */
export const PLAN_HITS_MAX = 50;

const norm = (s: string) => fold(s).replace(/ø|φ|⌀|\bfi(?=\s*\d)/g, "o").replace(/\s+/g, "");

export function searchPlan(query: string, pdf: readonly { str: string; box: [number, number, number, number] }[], ocr: readonly DetectedText[]): PlanHit[] {
  const q = norm(query.trim());
  if (!q) return [];
  const out: PlanHit[] = [];
  pdf.forEach((t, i) => { if (out.length < PLAN_HITS_MAX && norm(t.str).includes(q)) out.push({ id: `pdf-${i}`, text: t.str.trim(), box: t.box, from: "pdf" }); });
  for (const t of ocr) {
    if (out.length >= PLAN_HITS_MAX) break;
    if (norm(t.text).includes(q)) out.push({ id: t.id, text: t.text, box: t.box, from: "ocr" });
  }
  return out;
}

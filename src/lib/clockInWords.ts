import { fold } from "@/lib/fold";
import { parseNaturalDate } from "@/lib/parseNaturalDate";

/** Słowo do porównań: bez ogonków, wielkich liter i interpunkcji na brzegach. */
export const cleanWord = (w: string) => fold(w).replace(/^[([„"']+|[)\].,;:!?”"']+$/g, "");

/** Jednostki i waluty (po `cleanWord`): „2.50 zł”, „16.20 m” to ilość, nie godzina. */
const UNIT = /^(?:zl|zlotych|gr|pln|eur|euro|usd|€|\$|%|proc|mm|cm|dm|m|mb|km|m2|m3|m²|m³|ha|ar|g|dag|kg|t|ton|tony|ml|l|litr|litra|litrow|szt|sztuk|sztuki|h|godz|godzin|godziny|kw|kwh|w|v|a|bar|x)$/;
/** Koniec członu przed liczbą: „w piątek, 14.05”, „Zrobię jutro. 7.30 …”. Kropka po skrócie („pt.”) się nie liczy. */
const BREAK_AFTER = /[,;:!?)]$|\p{L}{4,}\.$/u;

interface ClockInWords {
  hours: number;
  minutes: number;
  /** Ile słów z `rest` zajęła godzina (z „o”). */
  used: number;
}

/**
 * Godzina zaraz po dacie albo powtarzaniu w zdaniu: „15:30”, „o 10”, „7.30”. Samotna liczba bez „o” nie jest godziną.
 * Kropka zapisuje też daty i kwoty, więc po dacie rozstrzyga `parseNaturalDate`, a tu odpadają ilości z jednostką
 * i wyliczenia dat („12.11, 14.11”). `head` — słowa daty lub powtarzania, `rest` — słowa po nich.
 */
export function clockAfter(head: readonly string[], rest: readonly string[], opts: { repeat?: boolean; now?: Date } = {}): ClockInWords | null {
  const withO = cleanWord(rest[0] ?? "") === "o";
  const at = withO ? 1 : 0;
  const m = /^(\d{1,2})(?:([:.])(\d{2}))?$/.exec(cleanWord(rest[at] ?? ""));
  if (!m || (m[3] === undefined && !withO)) return null;
  const clock = { hours: Number(m[1]), minutes: Number(m[3] ?? 0), used: at + 1 };
  if (clock.hours > 23 || clock.minutes > 59) return null;
  if (m[2] !== ".") return clock;

  const next = rest[at + 1] ?? "";
  // „16.20 w piwnicy”: samo „w” i „a” to zwykle wyraz, a nie waty i ampery — liczą się tylko wielką literą.
  if (UNIT.test(cleanWord(next) || next) && !/^[wa]$/.test(next)) return null;
  const last = head[head.length - 1] ?? "";
  if (!withO) {
    if (BREAK_AFTER.test(last)) return null;
    // Po dacie z cyfr i po powtarzaniu („co rok 14.05”) liczba, która może być datą, zostaje datą.
    const maybeDate = clock.minutes >= 1 && clock.minutes <= 12;
    if (maybeDate && (opts.repeat || /^\d{1,2}[./]\d{1,2}/.test(cleanWord(last)))) return null;
  }
  if (opts.repeat) return clock;
  const parsed = parseNaturalDate([...head, ...rest.slice(0, at + 1)].map(cleanWord).join(" "), opts.now);
  return parsed?.getHours() === clock.hours && parsed.getMinutes() === clock.minutes ? clock : null;
}

import { isImageRef } from "@/lib/imageStore";
import { safeLine } from "@/lib/safeText";
import { isPrint, timeInRange } from "./journalEntry";

/**
 * P2.4: podpis klienta na protokole odbioru. Obraz (PNG z pola podpisu) leży w `imageStore` jak
 * zdjęcia wpisów; karta budowy (`SiteCard.signature`) trzyma tylko klucz, imię i moment podpisu.
 * Podpis to dane osobowe: jedzie z kartą w kopii i synchronizacji (`journalRefsIn`), ale nie
 * w paczce ZIP ani w tekście protokołu. Usunięcie zdejmuje go z karty na wszystkich urządzeniach;
 * bajty sprząta `collectGarbage` (najpóźniej 7 dni od zapisu), starsze kopie danych i PDF-y zostają.
 */
export interface SiteSignature {
  /** Klucz bajtów PNG w `imageStore` (SHA-256). */
  image: string;
  /** Imię i nazwisko podpisującego, tak jak wpisał wykonawca. */
  name: string;
  /** Moment podpisu (ms). */
  at: number;
  /** Odcisk treści protokołu w chwili podpisu (`handoverPrint`); brak = podpis sprzed 2026-12-23. */
  print?: string;
  /** Odcisk wyceny w chwili podpisu (`quotePrint`); brak = bez zlecenia albo podpis sprzed 2026-12-30. */
  quote?: string;
  /** Odbiór częściowy: id pomieszczeń, pod którymi klient się podpisał (audyt P13); brak = cała budowa. */
  scope?: string[];
}

/** Czy podpis dotyczy protokołu o tym zakresie: podpis całości obejmuje każdą część, częściowy — tylko swoje pomieszczenia. */
export const signatureCovers = (sig: Pick<SiteSignature, "scope">, scope: readonly string[] = []): boolean =>
  !sig.scope || (scope.length > 0 && scope.every((id) => sig.scope!.includes(id)));

export const SIGNATURE_NAME_MAX = 80;
const SIGNATURE_SCOPE_MAX = 100;

/** Podpis w znanym kształcie albo `undefined` (brak, uszkodzony, obcy klucz). */
export function cleanSignature(raw: unknown): SiteSignature | undefined {
  const s = raw as Partial<SiteSignature> | null;
  if (!s || typeof s !== "object" || typeof s.image !== "string" || !isImageRef(s.image)) return undefined;
  // D13: liczba spoza zakresu dat (uszkodzony plik) dawała „Invalid Date” i wywracała okno podpisu.
  if (!timeInRange(s.at) || s.at <= 0) return undefined;
  // Bez znaków sterujących i przełączników kierunku tekstu — imienia na protokole nie da się wizualnie podrobić.
  const name = typeof s.name === "string"
    ? safeLine(s.name).slice(0, SIGNATURE_NAME_MAX)
    : "";
  const print = isPrint(s.print) ? s.print : undefined;
  const quote = isPrint(s.quote) ? s.quote : undefined;
  const scope = Array.isArray(s.scope) ? s.scope.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 80).slice(0, SIGNATURE_SCOPE_MAX) : [];
  return { image: s.image, name, at: s.at, ...(print ? { print } : {}), ...(quote ? { quote } : {}), ...(scope.length > 0 ? { scope } : {}) };
}

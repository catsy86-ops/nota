/**
 * Fala 2.2 planu dopracowania: jedno miejsce na grosze, formaty kwot i liczby do CSV. Kwoty w danych to grosze
 * (liczby całkowite), złotówki z ułamkiem tylko na wejściu z pola i w wyliczeniach pośrednich.
 */

/** Grosze → złote (może dać ułamek, np. 1999 → 19.99). */
export const groszeToZl = (grosze: number): number => grosze / 100;

/** Złote → grosze, zaokrąglone do całości (19.99 * 100 = 1998.9999999999998 → 1999). */
export const zlToGrosze = (zl: number): number => Math.round(zl * 100);

const FIXED = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1234550 → „12 345,50 zł” (pl-PL grupuje od 5 cyfr: 1234,50) (Intl daje twardą spację jako separator tysięcy). */
export const formatGrosze = (grosze: number): string => `${FIXED.format(grosze / 100)} zł`;

/** Złote z ułamkiem tylko wtedy, gdy trzeba: 12250.5 → „12 250,50 zł”, 18000 → „18 000 zł”. */
export const formatZlAuto = (zl: number): string =>
  `${zl.toLocaleString("pl-PL", { minimumFractionDigits: Number.isInteger(zl) ? 0 : 2, maximumFractionDigits: 2 })} zł`;

/** Liczba z dwoma miejscami i przecinkiem, bez separatora tysięcy — do CSV i pól tekstowych: 1234.5 → „1234,50”. */
export const csvFixed2 = (n: number): string => n.toFixed(2).replace(".", ",");

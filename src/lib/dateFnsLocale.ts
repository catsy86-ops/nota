import { formatDistanceToNow, type Locale as DateFnsLocale } from "date-fns";
import { pl } from "date-fns/locale";

/**
 * Język aplikacji dla `date-fns` i kalendarza wyboru daty (`react-day-picker`), które potrzebują własnego obiektu języka.
 * Osobno od `locale.ts`, żeby formatery nie ciągnęły `date-fns`. Zwykłe daty formatuje `dateFormat.ts`.
 */
export const dateFnsLocale = (): DateFnsLocale => pl;

/** „3 minuty temu”, „około godziny temu”, „za 2 dni”. */
export const fromNow = (at: number | Date): string => formatDistanceToNow(at, { locale: dateFnsLocale(), addSuffix: true });

import { useLayoutEffect, useRef, type HTMLAttributes } from "react";
import { animate } from "framer-motion";
import { useMotionPref } from "@/hooks/useMotionPref";
import { recentUserAction } from "@/lib/inputModality";
import { dur, ease } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Liczba, która przelicza się do nowej wartości krótkim tweenem (`dur.slow`) zamiast przeskakiwać (M5.4).
 * Liczy tylko po akcji użytkownika (`recentUserAction`) — zmiana z synchronizacji, pierwszy render
 * i ograniczony ruch od razu pokazują wynik. Tekst w DOM jest zawsze końcowy (czytnik ekranu, testy, kopiowanie);
 * wartości pośrednie idą do `data-roll`, które rysuje pseudoelement (`.num-roll` w `motion.css`), bez setState na klatkę.
 * Między liczbami całkowitymi pośrednie też są całkowite, więc w kwotach nie migają grosze.
 */
export function AnimatedNumber({ value, format, className, ...rest }: {
  value: number;
  /** Zapis liczby (np. kwota z groszy, czas z minut); domyślnie zaokrąglona liczba. */
  format?: (n: number) => string;
} & Omit<HTMLAttributes<HTMLSpanElement>, "children">) {
  const { reduced } = useMotionPref();
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const text = (n: number) => (format ? format(n) : String(Math.round(n)));
  const fmt = useRef(text);

  useLayoutEffect(() => {
    fmt.current = text;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    if (reduced || from === value || !recentUserAction()) {
      shown.current = value;
      return;
    }
    const whole = Number.isInteger(value);
    const roll = (v: number) => { shown.current = v; el.dataset.roll = fmt.current(whole ? Math.round(v) : v); };
    roll(from); // od razu, żeby przed pierwszą klatką nie mignął wynik
    const controls = animate(from, value, {
      duration: dur.slow,
      ease: ease.out,
      onUpdate: roll,
      onComplete: () => { shown.current = value; delete el.dataset.roll; },
    });
    return () => { controls.stop(); delete el.dataset.roll; };
  }, [value, reduced]);

  return <span ref={ref} className={cn("num-roll tabular-nums", className)} {...rest}><span>{text(value)}</span></span>;
}

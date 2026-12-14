import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Liczba zakreślona długopisem (plan wyglądu 2026-12-13, Faza 4): nieco krzywa, niedomknięta pętla wokół treści,
 * kolorem pióra (`--pen`) — jak wynik zakreślony w zeszycie. Pętla jest ozdobą (`aria-hidden`); treść czyta się normalnie.
 */
export function PenCircle({ children, className, draw }: {
  children: ReactNode;
  className?: string;
  /** Pióro zakreśla pętlę (R3, Faza 5): opóźnienie w ms, np. po odliczeniu wyniku. Bez — pętla stoi od razu. */
  draw?: number;
}) {
  return (
    <span className={cn("relative inline-grid place-items-center px-2.5 py-0.5", className)}>
      <svg aria-hidden viewBox="0 0 100 60" preserveAspectRatio="none" className="pointer-events-none absolute -inset-x-1.5 -inset-y-1 h-[calc(100%+0.5rem)] w-[calc(100%+0.75rem)] overflow-visible text-(--pen)">
        <path
          d="M58 4 C 26 2, 4 14, 6 32 C 8 50, 40 58, 66 54 C 90 50, 98 34, 92 20 C 86 8, 62 3, 40 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className={draw === undefined ? undefined : "pen-draw"}
          style={draw === undefined ? undefined : ({ "--pen-delay": `${draw}ms`, "--pen-dur": "300ms" } as CSSProperties)}
        />
      </svg>
      <span className="relative">{children}</span>
    </span>
  );
}

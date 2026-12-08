import { useEffect, useRef, useState, type RefObject } from "react";
import { useMotionValue, useSpring, useTransform } from "framer-motion";
import type { Note } from "@/hooks/useNotes";
import type { useNoteViewActions } from "@/hooks/NoteViewActionsContext";
import { haptic } from "@/lib/haptics";
import { countSwipe, showSwipeLabels } from "@/lib/swipeHint";
import { runWithoutConfirm } from "@/lib/confirmGate";
import { markPinned } from "@/lib/cardMotion";
import { toastWithUndo } from "@/lib/undoToast";

type Actions = ReturnType<typeof useNoteViewActions>;

/**
 * Gesty kafla: przesunięcie w bok na dotyku (przypnij / archiwizuj), przytrzymanie
 * (zaznaczenie) i przechył 3D przy najechaniu myszą. Wyciągnięte z `NoteCard` bez
 * zmiany zachowania; testy: `e2e/mobile.spec.ts`, `e2e/card-motion.spec.ts`,
 * `e2e/notes.spec.ts` (zaznaczanie), `e2e/board-table.spec.ts`.
 */
export function useCardGestures({
  note,
  isArchived,
  isEditing,
  selectionMode,
  cardRef,
  tilt,
  pinSparkle,
  onToggleSelect,
  onTogglePin,
  onArchive,
  onUnarchive,
  onLongPress,
}: {
  /** Przytrzymanie poza trybem zaznaczania (Q5.3): otwiera menu „⋯”. */
  onLongPress?: () => void;
  note: Note;
  isArchived: boolean | undefined;
  isEditing: boolean;
  selectionMode: boolean | undefined;
  cardRef: RefObject<HTMLDivElement | null>;
  /** Przechył włączony w ustawieniach i bez redukcji ruchu. */
  tilt: boolean;
  /** Iskry przy przypięciu gestem (po sprawdzeniu ustawień efektów i ruchu). */
  pinSparkle: boolean;
} & Pick<Actions, "onToggleSelect" | "onTogglePin" | "onArchive" | "onUnarchive">) {
  // Przesunięcie (dotyk): w prawo przypnij/odepnij, w lewo archiwizuj (w Archiwum: przywróć).
  // Kosz celowo nie ma gestu — tylko w arkuszu akcji, żeby przypadkowy ruch niczego nie usuwał.
  const isTouch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const canSwipePin = !!onTogglePin && !isArchived && !note.trashed;
  const canSwipeArchive = !note.trashed && (isArchived ? !!onUnarchive : !!onArchive);
  const swipeEnabled = isTouch && !isEditing && !selectionMode && (canSwipePin || canSwipeArchive);
  // Własny gest zamiast `drag="x"` framer-motion: ten przy montowaniu każdej karty tworzył węzeł projekcji
  // i mierzył układ (~0,5 s przy wejściu wyników wyszukiwania na telefonie). Sprężyna: `jump` w trakcie gestu,
  // `set(0)` po puszczeniu = powrót na miejsce (dawne `dragSnapToOrigin`).
  const swipeX = useSpring(0, { stiffness: 600, damping: 45 });
  const swipeGesture = useRef<{ id: number; x: number; y: number; locked: boolean; t: number; lastX: number; v: number } | null>(null);
  const pinOpacity = useTransform(swipeX, [0, 40, 110], [0, 0.5, 1]);
  const archiveOpacity = useTransform(swipeX, [0, -40, -110], [0, 0.5, 1]);
  const [swiping, setSwiping] = useState(false);
  // Podpisy w tle tylko przy pierwszych gestach (`lib/swipeHint.ts`); czytane na starcie gestu.
  const [swipeLabels, setSwipeLabels] = useState(false);

  // Dotyk (Q5.3, decyzja właściciela 2026-11-26): przytrzymanie otwiera menu „⋯” kafla (arkusz akcji, `onLongPress`);
  // w trybie zaznaczania przytrzymanie dalej przełącza zaznaczenie. Wejście w zaznaczanie: „Zaznacz” w arkuszu.
  const longPressTimer = useRef<number | undefined>(undefined);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  function cancelLongPress() {
    window.clearTimeout(longPressTimer.current);
    longPressStart.current = null;
  }
  function handleLongPressStart(e: React.PointerEvent) {
    // Po przytrzymaniu z arkuszem „⋯” przeglądarka nie wysyła `click`, który zdjąłby znacznik —
    // bez tego następne stuknięcie w kafel było połykane i notatka się nie otwierała.
    longPressed.current = false;
    if (e.pointerType === "mouse" || isEditing || !(onToggleSelect || onLongPress)) return;
    const target = e.target as Element;
    // Zdarzenia z portali (arkusz akcji) płyną drzewem Reacta — tylko dotyk w samym kaflu.
    if (!cardRef.current?.contains(target) || target.closest("button, a, input, textarea, [role='checkbox'], [data-drag-handle]")) return;
    longPressStart.current = { x: e.clientX, y: e.clientY };
    window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      longPressStart.current = null;
      haptic("selection");
      if (selectionMode || !onLongPress) onToggleSelect?.(note.id, false);
      else onLongPress();
    }, 450);
  }
  function handleLongPressMove(e: React.PointerEvent) {
    const s = longPressStart.current;
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) cancelLongPress();
  }
  useEffect(() => () => window.clearTimeout(longPressTimer.current), []);

  /** Start gestu: dotyk zaczęty na uchwycie przeciągania należy do dnd-kit (zmiana kolejności / kolumny tablicy). */
  function handleSwipeDown(e: React.PointerEvent) {
    if (!swipeEnabled || e.pointerType === "mouse" || (e.target as Element).closest("[data-drag-handle]")) return;
    swipeGesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, locked: false, t: e.timeStamp, lastX: e.clientX, v: 0 };
  }

  function handleSwipeMove(e: React.PointerEvent) {
    const g = swipeGesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    if (!g.locked) {
      // Blokada kierunku (dawne `dragDirectionLock`): pionowy ruch oddaje gest przewijaniu.
      if (Math.hypot(dx, e.clientY - g.y) < 8) return;
      if (Math.abs(e.clientY - g.y) >= Math.abs(dx)) { swipeGesture.current = null; return; }
      g.locked = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setSwipeLabels(showSwipeLabels());
      setSwiping(true);
    }
    const dt = e.timeStamp - g.t;
    if (dt > 0) g.v = ((e.clientX - g.lastX) / dt) * 1000;
    g.t = e.timeStamp;
    g.lastX = e.clientX;
    // Granice ±160 px (albo 0 po stronie bez akcji) i sprężystość 0,25 poza nimi.
    const max = canSwipePin ? 160 : 0;
    const min = canSwipeArchive ? -160 : 0;
    swipeX.jump(dx > max ? max + (dx - max) * 0.25 : dx < min ? min + (dx - min) * 0.25 : dx);
  }

  function handleSwipeUp(e: React.PointerEvent) {
    const g = swipeGesture.current;
    if (!g || g.id !== e.pointerId) return;
    swipeGesture.current = null;
    if (!g.locked) return;
    if (e.type === "pointercancel") { setSwiping(false); swipeX.set(0); return; }
    // Palec zatrzymany przed puszczeniem — bez „rzutu”.
    finishSwipe(e.clientX - g.x, e.timeStamp - g.t > 100 ? 0 : g.v);
  }

  function finishSwipe(dx: number, velocity: number) {
    setSwiping(false);
    const fast = Math.abs(velocity) > 500;
    const threshold = fast ? 60 : 110;
    if (dx > threshold && canSwipePin) {
      haptic("tap");
      countSwipe();
      const pinning = !note.pinned;
      if (pinning && pinSparkle) markPinned(note.id);
      onTogglePin?.(note.id);
      toastWithUndo(pinning ? "Przypięto" : "Odpięto", () => onTogglePin?.(note.id), { icon: "📌" });
    } else if (dx < -threshold && canSwipeArchive) {
      haptic("tap");
      countSwipe();
      runWithoutConfirm(() => (isArchived ? onUnarchive : onArchive)?.(note.id));
    }
    swipeX.set(0);
  }

  // Subtle 3D hover tilt — opt-in (effectsSettings.cardTilt), never with reduced motion.
  const mvX = useMotionValue(0);
  const mvY = useMotionValue(0);
  const rotX = useSpring(useTransform(mvY, [-0.5, 0.5], [4, -4]), { stiffness: 220, damping: 18 });
  const rotY = useSpring(useTransform(mvX, [-0.5, 0.5], [-4, 4]), { stiffness: 220, damping: 18 });

  function handleMove(e: React.MouseEvent<HTMLDivElement>) {
    if (isEditing || !tilt) return;
    const r = e.currentTarget.getBoundingClientRect();
    mvX.set((e.clientX - r.left) / r.width - 0.5);
    mvY.set((e.clientY - r.top) / r.height - 0.5);
  }
  function handleLeave() { mvX.set(0); mvY.set(0); }

  return {
    isTouch,
    canSwipePin,
    canSwipeArchive,
    swipeEnabled,
    swipeX,
    swiping,
    swipeLabels,
    pinOpacity,
    archiveOpacity,
    handleSwipeDown,
    handleSwipeMove,
    handleSwipeUp,
    handleLongPressStart,
    handleLongPressMove,
    cancelLongPress,
    longPressed,
    rotX,
    rotY,
    handleMove,
    handleLeave,
  };
}

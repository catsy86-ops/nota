import { barFill } from "@/lib/barFill";
import { useState } from "react";
import { m as motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronRight, ChevronUp, GripVertical, Plus, X } from "lucide-react";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { moveOpenItem } from "@/lib/checklistOrder";
import { childIds, toggleChecklistItem } from "@/lib/checklistTree";
import { useChecklistFolds } from "@/lib/checklistFolds";
import { cn } from "@/lib/utils";
import { CheckMark, StrikeText } from "@/components/ui/check-mark";
import { emojiShower } from "@/lib/celebrate";
import { haptic } from "@/lib/haptics";
import { toastWithUndo } from "@/lib/undoToast";
import { checklistToContent, contentToChecklist, parsePastedChecklist } from "@/lib/checklistPaste";
import type { ChecklistItem } from "@/hooks/useNotes";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";

export type { ChecklistItem };

interface ChecklistEditorProps {
  items: ChecklistItem[];
  onChange: (items: ChecklistItem[]) => void;
  readOnly?: boolean;
  /** Notatka, dla której zapamiętać zwinięte podzadania; nowa notatka jeszcze jej nie ma. */
  noteId?: string;
}

/**
 * Wiersz nieodhaczonej pozycji, który da się przeciągnąć za uchwyt (nowy plan 5.2). Ruch dnd-kit
 * (tylko w pionie) jest na wewnętrznym `div`, bo zewnętrzny `motion.div` sam steruje `transform`
 * (wejście, wyjście, `layout`) i nadpisałby przesunięcie.
 */
function SortableOpenRow({ id, children }: { id: string; children: (handle: React.HTMLAttributes<HTMLButtonElement>, dragging: boolean) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      className={cn("relative", isDragging && "z-raised rounded-control bg-card shadow-elevation-2")}
    >
      {children({ ...attributes, ...listeners }, isDragging)}
    </div>
  );
}

export function ChecklistEditor({ items, onChange, readOnly, noteId }: ChecklistEditorProps) {
  const [newItem, setNewItem] = useState("");
  // 5.2: w trakcie przeciągania i chwilę po upuszczeniu `layout` framer-motion jest wyłączony —
  // inaczej po zmianie kolejności wiersz wróciłby na stare miejsce i animował się drugi raz.
  const [dragging, setDragging] = useState(false);
  /** B2.3 planu końcowego: zwinięte pozycje główne (N5: pamiętane na urządzeniu, bez zapisu w notatce). */
  const [collapsed, toggleCollapsed] = useChecklistFolds(noteId);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  function handleDragEnd(e: DragEndEvent) {
    if (e.over) {
      const next = moveOpenItem(items, String(e.active.id), String(e.over.id));
      if (next !== items) { haptic("selection"); onChange(next); }
    }
    window.setTimeout(() => setDragging(false), 250);
  }
  // Ostatnio odhaczona pozycja: jej wiersz w „ukończonych” montuje się na nowo,
  // więc ptaszek i kreskę gra animacja wejścia, nie przejście.
  const [justChecked, setJustChecked] = useState<string | null>(null);

  function addItem() {
    const text = newItem.trim();
    if (!text) return;
    onChange([...items, { id: crypto.randomUUID(), text, checked: false }]);
    setNewItem("");
  }

  function toggleItem(id: string) {
    // 2.2: odhaczenie rodzica odhacza też podzadania — z „Cofnij”, bo zmienia więcej niż jeden wiersz.
    const { items: next, cascaded } = toggleChecklistItem(items, id);
    if (cascaded > 0) {
      const before = items;
      toastWithUndo(cascaded === 1 ? "Odhaczono też 1 podzadanie" : `Odhaczono też podzadania: ${cascaded}`, () => onChange(before), { id: "checklist-cascade" });
    }
    setJustChecked(next.find((i) => i.id === id)?.checked ? id : null);
    haptic(next.every((i) => i.checked) && items.some((i) => !i.checked) ? "success" : "selection");
    onChange(next);
    if (next.length > 0 && next.every((i) => i.checked) && items.some((i) => !i.checked)) {
      emojiShower(["🎉", "✅", "✨", "🥳"]);
    }
  }

  /** Wklejone kilka linii = kilka pozycji, wstawionych za `afterId` (albo na koniec). */
  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>, afterId?: string) {
    const parsed = parsePastedChecklist(e.clipboardData.getData("text"));
    if (!parsed) return;
    e.preventDefault();
    const added = parsed.map((p) => ({ ...p, id: crypto.randomUUID() }));
    if (!afterId) {
      // Tekst już wpisany w polu staje się początkiem pierwszej pozycji.
      const typed = newItem.trim();
      if (typed && added.length) added[0] = { ...added[0], text: `${typed} ${added[0].text}` };
      onChange([...items, ...added]);
      setNewItem("");
      return;
    }
    const at = items.findIndex((i) => i.id === afterId) + 1;
    onChange([...items.slice(0, at), ...added, ...items.slice(at)]);
  }

  /** Alt+↑/↓ w polu pozycji: zamiana miejscami z sąsiednią nieukończoną pozycją. */
  /** Czy pozycja może się przesunąć (jest sąsiad wśród nieodhaczonych) — do wyłączania przycisków. */
  function canMove(id: string, dir: -1 | 1): boolean {
    const open = items.filter((i) => !i.checked);
    const at = open.findIndex((i) => i.id === id);
    return at !== -1 && !!open[at + dir];
  }

  function moveItem(id: string, dir: -1 | 1) {
    const open = items.filter((i) => !i.checked);
    const at = open.findIndex((i) => i.id === id);
    const other = open[at + dir];
    if (at === -1 || !other) return;
    const a = items.findIndex((i) => i.id === id);
    const b = items.findIndex((i) => i.id === other.id);
    const next = [...items];
    [next[a], next[b]] = [next[b], next[a]];
    onChange(next);
    // Przesunięty wiersz jest przemontowywany przez układ — oddaj fokus polu.
    setTimeout(() => {
      document.querySelector<HTMLInputElement>(`input[data-checklist-item="${id}"]`)?.focus();
    }, 0);
  }

  /**
   * Tab / Shift+Tab w polu pozycji: wcięcie pod poprzednią nieukończoną pozycją
   * albo cofnięcie wcięcia. Zwraca `false`, gdy nic się nie zmienia — wtedy Tab
   * normalnie przenosi fokus (nie łapiemy użytkownika klawiatury w polu).
   */
  function setIndent(id: string, indent: boolean): boolean {
    const at = items.findIndex((i) => i.id === id);
    if (at === -1) return false;
    const item = items[at];
    if (indent) {
      if (item.indent === 1) return false;
      // Wcinać można tylko pod istniejącą pozycją; pierwsza nieukończona nie ma pod czym.
      if (!items.slice(0, at).some((i) => !i.checked)) return false;
      onChange(items.map((i) => (i.id === id ? { ...i, indent: 1 as const } : i)));
    } else {
      if (item.indent !== 1) return false;
      onChange(items.map((i) => {
        if (i.id !== id) return i;
        const { indent: _drop, ...rest } = i;
        return rest;
      }));
    }
    return true;
  }

  function removeItem(id: string) {
    onChange(items.filter((i) => i.id !== id));
  }

  /** Nowy wiersz montuje się po przejściu wejścia, więc fokus ponawiamy przez kilka klatek. */
  const focusItem = (id: string) => {
    let tries = 0;
    const attempt = () => {
      const el = document.querySelector<HTMLInputElement>(`input[data-checklist-item="${id}"]`);
      if (el) { el.focus(); return; }
      if (++tries < 12) requestAnimationFrame(attempt);
    };
    requestAnimationFrame(attempt);
  };

  /** Enter w polu pozycji: nowa pozycja tuż pod nią (z tym samym wcięciem), fokus w niej. */
  function insertBelow(id: string) {
    const at = items.findIndex((i) => i.id === id);
    if (at === -1) return;
    const fresh: ChecklistItem = { id: crypto.randomUUID(), text: "", checked: false, ...(items[at].indent === 1 ? { indent: 1 as const } : {}) };
    onChange([...items.slice(0, at + 1), fresh, ...items.slice(at + 1)]);
    focusItem(fresh.id);
  }

  /** Backspace na pustej pozycji usuwa ją, a fokus wraca do poprzedniej. */
  function removeEmpty(id: string) {
    const open = items.filter((i) => !i.checked);
    const at = open.findIndex((i) => i.id === id);
    const prev = open[at - 1];
    removeItem(id);
    if (prev) focusItem(prev.id);
  }

  /** B2.3: lista wielokrotna (zakupy, pakowanie) — wszystkie ukończone wracają do zrobienia, z Cofnij. */
  function uncheckAll() {
    const before = items;
    const n = items.filter((i) => i.checked).length;
    if (n === 0) return;
    onChange(items.map((i) => (i.checked ? { ...i, checked: false } : i)));
    toastWithUndo(`Odznaczono (${n})`, () => onChange(before));
  }

  function clearChecked() {
    const before = items;
    const removed = items.filter((i) => i.checked).length;
    if (removed === 0) return;
    onChange(items.filter((i) => !i.checked));
    toastWithUndo(`Usunięto ukończone (${removed})`, () => onChange(before));
  }

  function updateText(id: string, text: string) {
    onChange(items.map((i) => (i.id === id ? { ...i, text } : i)));
  }

  const openChildren = (id: string) => childIds(items, id).filter((c) => items.some((i) => i.id === c && !i.checked));
  const hiddenIds = new Set(collapsed.flatMap((id) => openChildren(id)));
  const unchecked = items.filter((i) => !i.checked && !hiddenIds.has(i.id));
  const checked = items.filter((i) => i.checked);

  return (
    <div className="space-y-1">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => setDragging(true)} onDragEnd={handleDragEnd} onDragCancel={() => setDragging(false)}>
      <SortableContext items={unchecked.map((i) => i.id)} strategy={verticalListSortingStrategy}>
      <AnimatePresence mode="popLayout">
        {unchecked.map((item) => (
          <motion.div
            key={item.id}
            layout={!dragging}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
          >
          <SortableOpenRow id={item.id}>
            {(handle) => (
          <div className={cn("flex items-center gap-2 group/item", item.indent === 1 && "ml-6")}>
            {!readOnly && (
              // Uchwyt: przeciąganie myszą i palcem (44 px na dotyku). Klawiatura: Alt+↑/↓ w polu pozycji.
              <button
                type="button"
                {...handle}
                tabIndex={-1}
                aria-label={`Przeciągnij: ${item.text || "pusta"}`}
                title="Przeciągnij, żeby zmienić kolejność (Alt+↑/↓)"
                className="-ml-1 grid shrink-0 cursor-grab touch-none place-items-center rounded text-faint opacity-0 transition-opacity hover:text-foreground group-hover/item:opacity-100 active:cursor-grabbing coarse:-ml-3 coarse:-mr-2 coarse:h-11 coarse:w-11 coarse:opacity-100"
              >
                <GripVertical className="size-3.5" aria-hidden />
              </button>
            )}
            <button
              type="button"
              role="checkbox"
              aria-checked={false}
              aria-label={`Odhacz: ${item.text || "element"}`}
              onClick={() => toggleItem(item.id)}
              className="group/check p-1 -m-1"
            >
              <CheckMark checked={false} />
            </button>
            {item.indent !== 1 && openChildren(item.id).length > 0 && (
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => toggleCollapsed(item.id)} aria-expanded={!collapsed.includes(item.id)}
                aria-label={`${collapsed.includes(item.id) ? "Rozwiń" : "Zwiń"} podzadania: ${item.text || "pozycja"}`}
                className="pressable -mx-1 w-auto min-w-6 shrink-0 px-0.5 text-muted-foreground hover:text-foreground">
                {collapsed.includes(item.id)
                  ? <span className="flex items-center text-2xs tabular-nums"><ChevronRight className="size-3.5" aria-hidden />{openChildren(item.id).length}</span>
                  : <ChevronDown className="size-3.5" aria-hidden />}
              </Button>
            )}
            {readOnly ? (
              <span className="text-sm text-foreground flex-1">{item.text}</span>
            ) : (
              <input
                value={item.text}
                onChange={(e) => updateText(item.id, e.target.value)}
                onPaste={(e) => handlePaste(e, item.id)}
                data-checklist-item={item.id}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (item.text.trim() === "") { setIndent(item.id, false); return; }
                    insertBelow(item.id);
                    return;
                  }
                  if (e.key === "Backspace" && item.text === "" && !e.altKey && !e.ctrlKey && !e.metaKey) {
                    e.preventDefault();
                    removeEmpty(item.id);
                    return;
                  }
                  if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey) {
                    if (setIndent(item.id, !e.shiftKey)) e.preventDefault();
                    return;
                  }
                  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  moveItem(item.id, e.key === "ArrowUp" ? -1 : 1);
                }}
                className="text-sm max-sm:text-base bg-transparent outline-hidden focus-visible:ring-2 focus-visible:ring-ring/60 rounded-sm text-foreground flex-1 min-w-0"
              />
            )}
            {!readOnly && !item.checked && (
              // Widoczne przesunięcie (bez przeciągania): na komputerze po najechaniu lub fokusie, na dotyku zawsze.
              <span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/item:opacity-100 focus-within:opacity-100 coarse:opacity-100">
                {(["up", "down"] as const).map((dirName) => {
                  const dir = dirName === "up" ? -1 : 1;
                  const label = dirName === "up" ? "Przesuń w górę" : "Przesuń w dół";
                  const Icon = dirName === "up" ? ChevronUp : ChevronDown;
                  return (
                    <IconButton
                      key={dirName}
                      size="sm"
                      onClick={() => moveItem(item.id, dir)}
                      disabled={!canMove(item.id, dir)}
                      aria-label={`${label}: ${item.text || "pusta"}`}
                      title={label}
                      className="size-5 coarse:h-11 coarse:w-9"
                    >
                      <Icon className="size-3.5" aria-hidden />
                    </IconButton>
                  );
                })}
              </span>
            )}
            {!readOnly && (
              <IconButton
                size="sm"
                onClick={() => removeItem(item.id)}
                aria-label={`Usuń pozycję: ${item.text || "pusta"}`}
                className="size-5 text-faint hover:text-destructive-ink opacity-0 coarse:opacity-100 group-hover/item:opacity-100 focus-visible:opacity-100 transition-opacity"
              >
                <X className="size-3.5" />
              </IconButton>
            )}
          </div>
            )}
          </SortableOpenRow>
          </motion.div>
        ))}
      </AnimatePresence>
      </SortableContext>
      </DndContext>

      {checked.length > 0 && (
        <div className="pt-1 border-t border-border/30 mt-2">
          <div className="flex items-center justify-between mb-1">
            <p className="ui-hint">
              {checked.length} ukończone
            </p>
            {!readOnly && (
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={uncheckAll}
                  className="h-6 px-1 text-2xs font-normal text-muted-foreground coarse:h-11 coarse:text-xs">
                  Odznacz wszystkie
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={clearChecked}
                  className="h-6 px-1 text-2xs font-normal text-muted-foreground coarse:h-11 coarse:text-xs">
                  Usuń ukończone
                </Button>
              </div>
            )}
          </div>
          {checked.map((item) => (
            <div key={item.id} className="flex items-center gap-2 group/item">
              <button
                type="button"
                role="checkbox"
                aria-checked
                aria-label={`Odznacz: ${item.text || "element"}`}
                onClick={() => toggleItem(item.id)}
                className="group/check p-1 -m-1"
              >
                <CheckMark checked drawIn={item.id === justChecked} />
              </button>
              <span className="text-sm text-muted-foreground flex-1">
                <StrikeText checked drawIn={item.id === justChecked}>{item.text}</StrikeText>
              </span>
              {!readOnly && (
                <IconButton
                  size="sm"
                  onClick={() => removeItem(item.id)}
                  aria-label={`Usuń pozycję: ${item.text || "pusta"}`}
                  className="size-5 text-faint hover:text-destructive-ink opacity-0 coarse:opacity-100 group-hover/item:opacity-100 focus-visible:opacity-100 transition-opacity"
                >
                  <X className="size-3.5" />
                </IconButton>
              )}
            </div>
          ))}
        </div>
      )}

      {!readOnly && (
        <div className="flex items-center gap-2 pt-1">
          <Plus className="size-4 text-faint shrink-0" />
          <input
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addItem()}
            onPaste={(e) => handlePaste(e)}
            placeholder="Dodaj element..."
            className="text-sm max-sm:text-base bg-transparent outline-hidden focus-visible:ring-2 focus-visible:ring-ring/60 rounded-sm text-foreground placeholder:text-muted-foreground flex-1 min-w-0"
          />
        </div>
      )}
    </div>
  );
}

/** Na kaflu cztery pozycje — reszta w czytniku i edytorze. */
const PREVIEW_ITEMS = 4;

/** Postęp listy „2/5” — kafel z tytułem pokazuje go obok tytułu zamiast paska pod listą. */
export function ChecklistCount({ items }: { items: ChecklistItem[] }) {
  if (!items.length) return null;
  const done = items.filter((i) => i.checked).length;
  return (
    <span className="ml-1.5 align-baseline font-body text-2xs font-medium tabular-nums text-muted-foreground" aria-label={`Zrobione ${done} z ${items.length}`}>
      {done}/{items.length}
    </span>
  );
}

export function ChecklistPreview({ items, onToggle, showProgress = true }: { items: ChecklistItem[]; onToggle?: (id: string) => void; showProgress?: boolean }) {
  if (!items.length) return null;
  const done = items.filter((i) => i.checked).length;
  // Cztery odhaczone pozycje na początku nie mogą ukrywać otwartych zadań: nieukończone idą pierwsze.
  const ordered = [...items.filter((i) => !i.checked), ...items.filter((i) => i.checked)];

  return (
    <div className="mt-1">
      {ordered.slice(0, PREVIEW_ITEMS).map((item) => (
        // Cały wiersz jest polem wyboru: na dotyku cel ma szerokość kafla, nie 14 px.
        <button
          key={item.id}
          type="button"
          role="checkbox"
          aria-checked={item.checked}
          disabled={!onToggle}
          onClick={(e) => { e.stopPropagation(); onToggle?.(item.id); }}
          className={cn("group/check flex w-full items-center gap-2 rounded-control py-0.5 [@media(pointer:coarse)]:py-2.5 text-left disabled:cursor-default", item.indent === 1 && "pl-4")}
        >
          <CheckMark checked={item.checked} size="sm" />
          <span className={cn("text-xs transition-colors duration-base", item.checked ? "text-muted-foreground" : "text-foreground/80")}>
            <StrikeText checked={item.checked}>{item.text}</StrikeText>
          </span>
        </button>
      ))}
      {items.length > PREVIEW_ITEMS && (
        <p className="text-2xs text-muted-foreground pl-5">+{items.length - PREVIEW_ITEMS} więcej</p>
      )}
      {showProgress && done > 0 && (
        <div className="flex items-center gap-2 mt-1">
          <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
            <div className="h-full bg-primary/60 rounded-full transition-transform motion-reduce:transition-none" style={barFill((done / items.length) * 100)} />
          </div>
          <span className="text-2xs text-muted-foreground">{done}/{items.length}</span>
        </div>
      )}
    </div>
  );
}

/** „Zamień na listę” (gdy jest treść) i „Zamień na tekst” (gdy są pozycje). `toList` mówi, czy pokazać listę. */
export function ChecklistConvertButtons({ content, checklist, onConvert }: {
  content: string;
  checklist: ChecklistItem[];
  onConvert: (result: { content: string; checklist: ChecklistItem[] }, toList: boolean) => void;
}) {
  const cls = "-ml-1 h-7 px-2 text-xs font-normal text-muted-foreground coarse:h-11";
  return (
    <>
      {content.trim() && (
        <Button type="button" variant="ghost" size="sm" className={cls} onClick={() => onConvert(contentToChecklist(content, checklist), true)}>
          Zamień na listę
        </Button>
      )}
      {checklist.length > 0 && (
        <Button type="button" variant="ghost" size="sm" className={cls} onClick={() => onConvert(checklistToContent(content, checklist), false)}>
          Zamień na tekst
        </Button>
      )}
    </>
  );
}

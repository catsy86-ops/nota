import { useState } from "react";
import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";

/**
 * Zwinięte podzadania każdej notatki (N5): id notatki → id zwiniętych pozycji. Tylko na tym urządzeniu — zwinięcie
 * to sposób patrzenia, nie zmiana notatki, więc nie rusza `updatedAt`, synchronizacji ani kopii.
 */
export type ChecklistFolds = Record<string, string[]>;

const MAX_NOTES = 200;
const MAX_ITEMS = 100;

function sanitize(stored: unknown): ChecklistFolds {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  const entries = Object.entries(stored)
    .map(([id, items]) => [id, Array.isArray(items) ? items.filter((i): i is string => typeof i === "string").slice(-MAX_ITEMS) : []] as const)
    .filter(([, items]) => items.length > 0);
  return Object.fromEntries(entries.slice(-MAX_NOTES));
}

const store = createPersistedStore<ChecklistFolds>(POWLOKA.checklistFolds, {}, { merge: (_defaults, stored) => sanitize(stored) });

/** Zwija albo rozwija pozycję. Ostatnio zmieniana notatka idzie na koniec, a ponad limit wypadają najdawniejsze. */
export function toggleFold(folds: ChecklistFolds, noteId: string, itemId: string): ChecklistFolds {
  const { [noteId]: current = [], ...rest } = folds;
  const next = current.includes(itemId) ? current.filter((i) => i !== itemId) : [...current, itemId];
  return sanitize({ ...rest, [noteId]: next });
}

const NONE: readonly string[] = [];

/** Zwinięte pozycje i przełącznik; bez `noteId` (nowa notatka) stan żyje tylko w komponencie. */
export function useChecklistFolds(noteId?: string): [readonly string[], (itemId: string) => void] {
  const [local, setLocal] = useState<ChecklistFolds>({});
  const saved = store.use();
  const key = noteId ?? "";
  const toggle = (itemId: string) => {
    if (noteId) store.set(toggleFold(store.get(), noteId, itemId));
    else setLocal((prev) => toggleFold(prev, key, itemId));
  };
  return [(noteId ? saved : local)[key] ?? NONE, toggle];
}

import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";

/** Notatka, która powstaje z szablonu sama: dnia, tygodnia albo miesiąca (N2). Każda ma najwyżej jeden szablon. */
export const TEMPLATE_ROLES = ["day", "week", "month"] as const;
export type TemplateRole = (typeof TEMPLATE_ROLES)[number];

/** Własny szablon notatki: tytuł i treść mogą zawierać zmienne (`lib/templateVars.ts`). */
export interface CustomTemplate {
  id: string;
  name: string;
  emoji: string;
  title: string;
  content: string;
  labels: string[];
  /** Bez roli szablon jest tylko w pasku „Szablony”. */
  role?: TemplateRole;
}

const MAX_CUSTOM_TEMPLATES = 20;

function sanitize(list: unknown): CustomTemplate[] {
  if (!Array.isArray(list)) return [];
  const out: CustomTemplate[] = [];
  const taken = new Set<TemplateRole>();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const t = raw as Partial<CustomTemplate>;
    if (typeof t.id !== "string" || typeof t.name !== "string" || !t.name.trim()) continue;
    const role = TEMPLATE_ROLES.find((r) => r === t.role && !taken.has(r));
    if (role) taken.add(role);
    out.push({
      id: t.id,
      name: t.name.slice(0, 40),
      emoji: typeof t.emoji === "string" ? t.emoji.slice(0, 8) : "",
      title: typeof t.title === "string" ? t.title.slice(0, 200) : "",
      content: typeof t.content === "string" ? t.content.slice(0, 20000) : "",
      labels: Array.isArray(t.labels) ? t.labels.filter((l): l is string => typeof l === "string").slice(0, 10) : [],
      ...(role ? { role } : {}),
    });
    if (out.length >= MAX_CUSTOM_TEMPLATES) break;
  }
  return out;
}

const store = createPersistedStore<CustomTemplate[]>(POWLOKA.templates, [], {
  merge: (defaults, stored) => (Array.isArray(stored) ? sanitize(stored) : defaults),
});

export function useCustomTemplates(): CustomTemplate[] {
  return store.use();
}

/** Szablon notatki dnia, tygodnia albo miesiąca; `undefined` = układ wbudowany. */
export function templateForRole(role: TemplateRole): CustomTemplate | undefined {
  return store.get().find((t) => t.role === role);
}

/** Dodaje albo podmienia (po `id`) szablon; jego rolę traci poprzedni szablon. Zwraca `false`, gdy limit jest wyczerpany. */
export function saveCustomTemplate(t: CustomTemplate): boolean {
  const list = store.get();
  const exists = list.some((x) => x.id === t.id);
  if (!exists && list.length >= MAX_CUSTOM_TEMPLATES) return false;
  const [clean] = sanitize([t]);
  if (!clean) return false;
  const others = list.map((x) => {
    if (x.id === t.id) return clean;
    if (!clean.role || x.role !== clean.role) return x;
    const { role: _taken, ...rest } = x;
    return rest;
  });
  store.set(exists ? others : [...others, clean]);
  return true;
}

export function deleteCustomTemplate(id: string) {
  store.set(store.get().filter((t) => t.id !== id));
}

import { templateForRole, type TemplateRole } from "@/lib/customTemplates";
import { renderTemplate } from "@/lib/templateVars";

interface Draft {
  title: string;
  content: string;
  labels: string[];
}

/**
 * Treść nowej notatki dnia, tygodnia albo miesiąca (N2): z własnego szablonu z tą rolą, a bez niego — `builtin`.
 * Pusty tytuł szablonu zostawia tytuł wbudowany. Etykieta wbudowana zostaje zawsze, etykiety szablonu dochodzą do niej.
 */
export function roleDraft(role: TemplateRole, builtin: Draft, now: number): Draft {
  const t = templateForRole(role);
  if (!t) return builtin;
  const at = new Date(now);
  return {
    title: renderTemplate(t.title, at).trim() || builtin.title,
    content: renderTemplate(t.content, at),
    labels: [...new Set([...builtin.labels, ...t.labels])],
  };
}

import { Lightbulb, ListChecks, Users, Plane, Coffee } from "lucide-react";
import type { NoteColor, ChecklistItem } from "@/hooks/useNotes";
import { dateWeekdayLong } from "@/lib/dateFormat";
import { LIST_TEMPLATES, listTemplateChecklist } from "@/lib/listTemplates";
import type { CustomTemplate } from "@/lib/customTemplates";
import { renderTemplate } from "@/lib/templateVars";

interface Template {
  id: string;
  emoji: string;
  label: string;
  icon: React.ElementType;
  color: NoteColor;
  build: () => { title: string; content: string; checklist: ChecklistItem[]; labels: string[] };
}

function uid() { return crypto.randomUUID(); }

const today = () => dateWeekdayLong(new Date());

export const TEMPLATES: Template[] = [
  {
    id: "idea", emoji: "💡", label: "Pomysł", icon: Lightbulb, color: "sand",
    build: () => ({
      title: "Nowy pomysł 💡",
      content: "**Co to jest?**\n\n**Dlaczego warto?**\n\n**Pierwszy krok:**",
      checklist: [], labels: ["pomysły"],
    }),
  },
  {
    id: "todo", emoji: "✅", label: "Lista zadań", icon: ListChecks, color: "mint",
    build: () => ({
      title: `TODO — ${today()}`,
      content: "",
      checklist: [
        { id: uid(), text: "Pierwsze zadanie", checked: false },
        { id: uid(), text: "Drugie zadanie", checked: false },
        { id: uid(), text: "Trzecie zadanie", checked: false },
      ],
      labels: ["zadania"],
    }),
  },
  {
    id: "meeting", emoji: "👥", label: "Spotkanie", icon: Users, color: "sky",
    build: () => ({
      title: `Notatki ze spotkania — ${today()}`,
      content: "**Uczestnicy:**\n\n**Tematy:**\n- \n\n**Decyzje:**\n- \n\n**Następne kroki:**",
      checklist: [], labels: ["spotkania"],
    }),
  },
  {
    id: "travel", emoji: "✈️", label: "Podróż", icon: Plane, color: "coral",
    build: () => ({
      title: "Plan podróży ✈️",
      content: "**Cel:**\n**Daty:**\n**Budżet:**",
      checklist: [
        { id: uid(), text: "Bilety", checked: false },
        { id: uid(), text: "Nocleg", checked: false },
        { id: uid(), text: "Spakować się", checked: false },
      ],
      labels: ["podróże"],
    }),
  },
  {
    id: "recipe", emoji: "🍳", label: "Przepis", icon: Coffee, color: "peach",
    build: () => ({
      title: "Mój przepis 🍳",
      content: "**Składniki:**\n- \n\n**Przygotowanie:**\n1. ",
      checklist: [], labels: ["przepisy"],
    }),
  },
];

/** Szablon do wyboru jako domyślny dla folderu (5.9): wbudowane i własne, z tym samym `build`. */
export interface TemplateChoice {
  id: string;
  label: string;
  emoji: string;
  build: () => { title: string; content: string; color: NoteColor; checklist: ChecklistItem[]; labels: string[] };
}

export function templateChoices(custom: readonly CustomTemplate[]): TemplateChoice[] {
  return [
    ...TEMPLATES.map((t) => ({ id: t.id, label: t.label, emoji: t.emoji, build: () => ({ ...t.build(), color: t.color }) })),
    ...LIST_TEMPLATES.map((t) => ({
      id: `list-${t.id}`, label: t.label, emoji: t.emoji,
      build: () => ({ title: t.label, content: "", color: t.color, checklist: listTemplateChecklist(t), labels: [...t.labels] }),
    })),
    ...custom.map((t) => ({
      id: t.id, label: t.name, emoji: t.emoji || "📄",
      build: () => {
        const now = new Date();
        return { title: renderTemplate(t.title, now), content: renderTemplate(t.content, now), color: "default" as NoteColor, checklist: [], labels: t.labels };
      },
    })),
  ];
}

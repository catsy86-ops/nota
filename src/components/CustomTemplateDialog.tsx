import { useState } from "react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { deleteCustomTemplate, saveCustomTemplate, templateForRole, type CustomTemplate, type TemplateRole } from "@/lib/customTemplates";
import { renderTemplate, TEMPLATE_VARIABLES } from "@/lib/templateVars";
import { toast } from "sonner";
import { toastWithUndo } from "@/lib/undoToast";

type RoleChoice = TemplateRole | "none";
const ROLES: { value: RoleChoice; label: string }[] = [
  { value: "none", label: "Zwykły" },
  { value: "day", label: "Dzień" },
  { value: "week", label: "Tydzień" },
  { value: "month", label: "Miesiąc" },
];
const ROLE_NOTE: Record<TemplateRole, string> = { day: "notatka dnia", week: "notatka tygodnia", month: "notatka miesiąca" };

/** Co zmieni wybrana rola: skąd weźmie się notatka i który szablon ją odda. */
function roleHint(role: RoleChoice, id: string | undefined): string {
  if (role === "none") return "Do wyboru w pasku „Szablony”.";
  const current = templateForRole(role);
  const replaced = current && current.id !== id ? ` Zastąpi szablon „${current.name}”.` : "";
  return `Każda nowa ${ROLE_NOTE[role]} powstanie z tego szablonu.${replaced}`;
}

interface Props {
  /** `null` = nowy szablon; obiekt = edycja istniejącego. */
  template: CustomTemplate | null;
  onOpenChange: (open: boolean) => void;
}

/** Edytor własnego szablonu: tytuł i treść ze zmiennymi `{{data}}`, podgląd wyniku na żywo. */
export function CustomTemplateDialog({ template, onOpenChange }: Props) {
  const [name, setName] = useState(template?.name ?? "");
  const [emoji, setEmoji] = useState(template?.emoji ?? "");
  const [title, setTitle] = useState(template?.title ?? "");
  const [content, setContent] = useState(template?.content ?? "");
  const [labels, setLabels] = useState((template?.labels ?? []).join(", "));
  const [role, setRole] = useState<RoleChoice>(template?.role ?? "none");

  function save() {
    if (!name.trim()) return;
    const ok = saveCustomTemplate({
      id: template?.id ?? crypto.randomUUID(),
      name: name.trim(),
      emoji: emoji.trim(),
      title,
      content,
      labels: labels.split(",").map((l) => l.trim().replace(/^#/, "")).filter(Boolean),
      ...(role === "none" ? {} : { role }),
    });
    if (!ok) { toast.error("Osiągnięto limit szablonów", { description: "Usuń jakiś szablon, by dodać nowy." }); return; }
    toast.success(`Zapisano szablon „${name.trim()}”`);
    onOpenChange(false);
  }

  function remove() {
    if (!template) return;
    const snap = template;
    deleteCustomTemplate(template.id);
    toastWithUndo(`Usunięto szablon „${template.name}”`, () => { saveCustomTemplate(snap); }, { icon: "🗑️" });
    onOpenChange(false);
  }

  const preview = renderTemplate(title);

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{template ? "Edytuj szablon" : "Nowy szablon"}</DialogTitle>
          <DialogDescription>
            Zmienne podstawią się przy tworzeniu notatki: {TEMPLATE_VARIABLES.map((v) => `{{${v.name}}}`).join(", ")}.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="grid grid-cols-[1fr_5rem] gap-2">
            <Field label="Nazwa szablonu">
              {(c) => <Input {...c} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="np. Dziennik" autoFocus />}
            </Field>
            <Field label="Ikona">
              {(c) => <Input {...c} value={emoji} maxLength={4} onChange={(e) => setEmoji(e.target.value)} placeholder="📓" />}
            </Field>
          </div>
          <Field label="Tytuł notatki" hint={title.includes("{{") ? <>Wyjdzie: {preview || "—"}</> : null}>
            {(c) => <Input {...c} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Dziennik — {{data}}" />}
          </Field>
          <Field label="Treść">
            {(c) => <textarea
              {...c}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              placeholder={"Dzisiaj ({{dzień}}, {{godzina}}):\n\n- "}
              className="w-full rounded-control border border-input bg-background px-3 py-2 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring resize-y"
            />}
          </Field>
          <Field label="Etykiety (po przecinku)">
            {(c) => <Input {...c} value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="dziennik, osobiste" />}
          </Field>
          <div className="space-y-1.5">
            <p className="ui-label" aria-hidden>Używaj jako</p>
            <Segmented label="Używaj jako" options={ROLES} value={role} onChange={setRole} />
            <p className="ui-hint" aria-live="polite">{roleHint(role, template?.id)}</p>
          </div>
          <ResponsiveDialogFooter className="gap-2 sm:justify-between">
            {template ? <Button type="button" variant="ghost" className="text-destructive-ink" onClick={remove}>Usuń szablon</Button> : <span />}
            <Button type="submit" disabled={!name.trim()}>Zapisz szablon</Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}

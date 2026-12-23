import { readTextFile } from "@/lib/readTextFile";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { pluralPl } from "@/lib/plural";
import { TOPICS } from "@/lib/study/content";
import { CUSTOM_ANSWER_MAX, CUSTOM_EXPLANATION_MAX, CUSTOM_TEXT_MAX, type CustomQuestion } from "@/lib/study/custom";
import { addCustomQuestion, updateCustomQuestion, useStudySlice } from "@/lib/study/store";
import { ownTopicTitle } from "@/lib/study/custom";
import { parseQuestionsMd } from "@/lib/study/questionsMd";
import type { CustomPrefill } from "@/lib/study/customPrefill";
import { TopicSelect } from "./CustomChecklistForm";
import { deleteCustom } from "@/lib/study/customActions";

/** Import z .md (P4.5): każde poprawne pytanie idzie przez `addCustomQuestion` (walidacja, limit); błędy z numerami wierszy. */
async function importQuestionsMd(file: File, topic: string) {
  let text: string;
  try { text = await readTextFile(file); } catch (e) { toast.error((e as Error).message); return; }
  const { questions, errors } = parseQuestionsMd(text);
  let added = 0;
  for (const q of questions) {
    if (addCustomQuestion({ topic, question: q.question, correct: q.correct, wrong: q.wrong, explanation: q.explanation })) added += 1;
  }
  const skipped = errors.length + (questions.length - added);
  if (added > 0) toast.success(`Dodano ${added} ${pluralPl(added, ["pytanie", "pytania", "pytań"])}`);
  if (skipped > 0) {
    const first = errors.slice(0, 3).map((e) => `wiersz ${e.line}: ${e.message}`).join(" ");
    toast.error(`Pominięto ${skipped} ${pluralPl(skipped, ["wpis", "wpisy", "wpisów"])}.${first ? " " + first : ""}`);
  }
  if (added === 0 && skipped === 0) toast("W pliku nie ma pytań w formacie P: / A: / N:");
}

type Draft = { topic: string; question: string; correct: string; wrong: [string, string, string]; explanation: string; /** NA3: fiszka, bez błędnych odpowiedzi. */ flash: boolean };
const EMPTY = (topic: string, flash = false): Draft => ({ topic, question: "", correct: "", wrong: ["", "", ""], explanation: "", flash });

/** Walidacja po stronie formularza: komunikat przy polu, zanim zapis w ogóle pójdzie. */
function draftError(d: Draft): string | null {
  if (!d.question.trim()) return "Wpisz treść pytania.";
  if (!d.correct.trim()) return d.flash ? "Wpisz odpowiedź." : "Wpisz poprawną odpowiedź.";
  if (!d.flash && d.wrong.some((w) => !w.trim())) return "Wypełnij wszystkie trzy błędne odpowiedzi.";
  const all = [d.correct, ...(d.flash ? [] : d.wrong)].map((x) => x.trim());
  if (new Set(all).size !== all.length) return "Odpowiedzi muszą być różne.";
  if (d.question.trim().length > CUSTOM_TEXT_MAX) return `Pytanie ma najwyżej ${CUSTOM_TEXT_MAX} znaków.`;
  if (all.some((x) => x.length > CUSTOM_ANSWER_MAX)) return `Odpowiedź ma najwyżej ${CUSTOM_ANSWER_MAX} znaków.`;
  if (d.explanation.trim().length > CUSTOM_EXPLANATION_MAX) return `Wyjaśnienie ma najwyżej ${CUSTOM_EXPLANATION_MAX} znaków.`;
  return null;
}

/**
 * Własne pytania do quizu (N5). Formularz jak w quizie: poprawna odpowiedź i trzy
 * błędne, quiz sam miesza kolejność. Pytanie dostaje powtórki SM-2 jak materiał.
 */
export function CustomQuestionsDialog({ open, onOpenChange, prefill, extra }: { open: boolean; onOpenChange: (open: boolean) => void; /** Szkic z rozwiązanego problemu (§4.2); nowy obiekt = nowe wypełnienie. */ prefill?: CustomPrefill | null; /** Dodatkowa sekcja na końcu okna — z quizu „Moje tematy” (plan wyglądu, Faza 4). */ extra?: ReactNode }) {
  const custom = useStudySlice((s) => s.custom);
  const questions = custom.filter((e): e is CustomQuestion => e.kind === "question");
  const [draft, setDraft] = useState<Draft>(() => EMPTY(TOPICS[0].id));
  const importRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Edycja istniejącego pytania: formularz wypełniony, zapis podmienia treść pod tym samym id (§4 P6).
  const [editingId, setEditingId] = useState<string | null>(null);

  const startEdit = (q: CustomQuestion) => {
    setEditingId(q.id);
    setError(null);
    setDraft({ topic: q.topic, question: q.question, correct: q.correct, wrong: q.wrong.length ? [...q.wrong] : ["", "", ""], explanation: q.explanation, flash: q.wrong.length === 0 });
  };
  const cancelEdit = () => { setEditingId(null); setError(null); setDraft(EMPTY(TOPICS[0].id)); };

  // Szkic z problemu: pytanie i poprawna odpowiedź od razu, błędne do uzupełnienia.
  // Nowe dane do wypełnienia ustawiają formularz — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [seenPrefill, setSeenPrefill] = useState<typeof prefill | undefined>(undefined);
  if (seenPrefill !== prefill) {
    setSeenPrefill(prefill);
    if (prefill) {
      setEditingId(null);
      setError(null);
      setDraft({ ...EMPTY(prefill.topic && TOPICS.some((t) => t.id === prefill.topic) ? prefill.topic : TOPICS[0].id), question: prefill.question, correct: prefill.correct });
    }
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (error) setError(null);
  };
  const setWrong = (i: number, value: string) => {
    setDraft((d) => ({ ...d, wrong: d.wrong.map((w, j) => (j === i ? value : w)) as Draft["wrong"] }));
    if (error) setError(null);
  };

  function save() {
    const problem = draftError(draft);
    if (problem) { setError(problem); return; }
    const input = {
      topic: draft.topic,
      question: draft.question.trim(),
      correct: draft.correct.trim(),
      wrong: draft.flash ? [] as [] : draft.wrong.map((w) => w.trim()) as Draft["wrong"],
      explanation: draft.explanation.trim(),
    };
    if (editingId) {
      const updated = updateCustomQuestion(editingId, input);
      if (!updated) { setError("Nie udało się zapisać zmian."); return; }
      setEditingId(null);
      setDraft(EMPTY(draft.topic, draft.flash));
      setError(null);
      toast.success("Zapisano zmiany w pytaniu");
      return;
    }
    const saved = addCustomQuestion(input);
    if (!saved) { setError("Nie udało się zapisać. Może są już 200 własnych wpisów."); return; }
    setDraft(EMPTY(draft.topic, draft.flash));
    setError(null);
    toast.success(draft.flash ? "Dodano fiszkę do quizu" : "Dodano pytanie do quizu");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-sheet overflow-y-auto sm:max-w-xl" data-testid="custom-questions">
        <div className="pr-8">
          <DialogTitle className="font-display text-lg">Moje pytania</DialogTitle>
          <DialogDescription className="text-xs">
            Pytania z czterema odpowiedziami albo fiszki z jedną. Wracają do powtórki jak każde inne.
          </DialogDescription>
        </div>

        <form
          className="space-y-3"
          noValidate
          onSubmit={(e) => { e.preventDefault(); save(); }}
        >
          <Field label="Temat">
            {(c) => <TopicSelect id={c.id} value={draft.topic} onChange={(t) => set("topic", t)} ariaLabel="Temat pytania" />}
          </Field>
          <label className="flex items-center gap-2 text-sm coarse:min-h-11">
            <Checkbox checked={draft.flash} onCheckedChange={(v) => set("flash", v === true)} />
            Fiszka: tylko odpowiedź do odsłonięcia, bez błędnych
          </label>
          <Field label="Pytanie">
            {(c) => <Input {...c} value={draft.question} maxLength={CUSTOM_TEXT_MAX} onChange={(e) => set("question", e.target.value)} />}
          </Field>
          <Field label={draft.flash ? "Odpowiedź" : "Poprawna odpowiedź"}>
            {(c) => <Input {...c} value={draft.correct} maxLength={CUSTOM_ANSWER_MAX} onChange={(e) => set("correct", e.target.value)} />}
          </Field>
          {!draft.flash && draft.wrong.map((w, i) => (
            <Field key={i} label={`Błędna odpowiedź ${i + 1}`}>
              {(c) => <Input {...c} value={w} maxLength={CUSTOM_ANSWER_MAX} onChange={(e) => setWrong(i, e.target.value)} />}
            </Field>
          ))}
          <Field label="Wyjaśnienie" optional>
            {(c) => <Input {...c} value={draft.explanation} maxLength={CUSTOM_EXPLANATION_MAX} onChange={(e) => set("explanation", e.target.value)} />}
          </Field>
          {error && <p role="alert" className="text-xs text-destructive-ink">{error}</p>}
          <div className="flex justify-end">
            <Button type="submit" className="coarse:h-11">{editingId ? "Zapisz zmiany" : "Dodaj pytanie"}</Button>
            {editingId && <Button type="button" variant="ghost" onClick={cancelEdit} className="coarse:h-11">Anuluj</Button>}
            <input ref={importRef} type="file" accept=".md,.txt,text/markdown,text/plain" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void importQuestionsMd(file, draft.topic); }} />
            <Button type="button" variant="outline" onClick={() => importRef.current?.click()} className="coarse:h-11">Importuj z pliku .md</Button>
          </div>
        </form>

        <section aria-label="Moje pytania" className="space-y-2 border-t border-border pt-4">
          <h3 className="text-xs font-medium text-muted-foreground">
            {questions.length === 0 ? "Jeszcze nic nie dodano" : `${questions.length} ${pluralPl(questions.length, ["pytanie", "pytania", "pytań"])}`}
          </h3>
          {questions.length > 0 && (
            <ul className="space-y-2">
              {questions.map((q) => (
                <li key={q.id} className="flex items-start gap-2 text-sm">
                  <span className="min-w-0 flex-1">
                    {q.question}
                    <span className="block text-xs text-muted-foreground">{TOPICS.find((t) => t.id === q.topic)?.title ?? ownTopicTitle(custom, q.topic) ?? q.topic}</span>
                  </span>
                  <Button variant="ghost" size="sm" aria-label={`Edytuj pytanie: ${q.question}`} onClick={() => startEdit(q)} className="coarse:h-11">
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Usuń pytanie: ${q.question}`}
                    onClick={() => deleteCustom(q, q.question)}
                    className="coarse:h-11"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {extra}
      </ResponsiveDialogContent>
    </Dialog>
  );
}

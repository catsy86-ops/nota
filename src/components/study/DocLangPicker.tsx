import { useId } from "react";
import { Button } from "@/components/ui/button";
import { DOC_LANG_LABEL, DOC_LANGS, type DocLang } from "@/lib/study/docLang";

const SHOWN = 4;

/** Wybór języka dokumentu dla klienta (krok 56a) i lista tekstów, które wpisano ręcznie, więc zostaną po polsku. */
export function DocLangPicker({ label = "Język dokumentu", lang, onLang, untranslated }: { label?: string; lang: DocLang; onLang: (lang: DocLang) => void; untranslated: readonly string[] }) {
  const id = useId();
  const more = untranslated.length - SHOWN;
  return (
    <div className="space-y-1.5" data-testid="doc-lang">
      <p className="ui-label" id={id}>{label}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={id}>
        {DOC_LANGS.map((l) => (
          <Button key={l} type="button" variant="chip" size="chip-md" aria-pressed={lang === l} onClick={() => onLang(l)} className={lang === l ? "font-medium" : "text-muted-foreground"}>
            {DOC_LANG_LABEL[l]}
          </Button>
        ))}
      </div>
      <div role="status">
        {lang !== "pl" && untranslated.length > 0 && (
          <p className="ui-hint break-words" data-testid="doc-lang-left">
            Zostanie po polsku, bo to Twój tekst: {untranslated.slice(0, SHOWN).map((s) => `„${s.length > 60 ? `${s.slice(0, 60).trimEnd()}…` : s}”`).join(", ")}{more > 0 ? ` i jeszcze ${more}` : ""}.
          </p>
        )}
      </div>
    </div>
  );
}

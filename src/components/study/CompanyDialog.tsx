import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isValidNip } from "@/lib/ksef/nip";
import { answerCompanyQuestion, getCompany, saveCompany, useCompanyQuestion } from "@/lib/study/company";
import { CompanyFields } from "./CompanyFields";

/** Pytanie o dane firmy przy pierwszym dokumencie (krok 2.6); otwiera je `ensureCompany`. Zamknięcie okna przerywa robienie PDF-u. */
export function CompanyDialog() {
  const open = useCompanyQuestion();
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) answerCompanyQuestion("cancel"); }}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-lg" data-testid="company-dialog">
        <DialogHeader>
          <DialogTitle className="pr-8">Od kogo jest ten dokument?</DialogTitle>
          <DialogDescription>Te dane będą na górze wycen, protokołów i rozliczeń. Wystarczy nazwa, resztę uzupełnisz w Ustawieniach → Praca → „Dane firmy”.</DialogDescription>
        </DialogHeader>
        <CompanyForm />
      </DialogContent>
    </Dialog>
  );
}

function CompanyForm() {
  const [value, setValue] = useState(getCompany);
  const [nameMissing, setNameMissing] = useState(false);
  return (
    <form className="space-y-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const noName = !value.name.trim();
      setNameMissing(noName);
      if (noName || (value.nip.trim() && !isValidNip(value.nip))) {
        e.currentTarget.querySelector<HTMLElement>(`[data-company="${noName ? "name" : "nip"}"]`)?.focus();
        return;
      }
      saveCompany(value);
      answerCompanyQuestion("go");
    }}>
      <CompanyFields value={value} nameMissing={nameMissing} onChange={(c) => { setValue(c); setNameMissing(false); }} />
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="submit" className="coarse:h-11">Zapisz i zrób PDF</Button>
        <Button type="button" variant="outline" className="coarse:h-11" onClick={() => answerCompanyQuestion("go")}>Bez danych firmy</Button>
      </div>
    </form>
  );
}

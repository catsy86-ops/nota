import { useState } from "react";
import { CompanyFields } from "@/components/study/CompanyFields";
import { saveCompany, useCompany, type Company } from "@/lib/study/company";
import { Section } from "./SettingsShared";

/** Ustawienia → Ogólne → „Dane firmy”: zapis przy wyjściu z pola, jak w sąsiednich ustawieniach. */
export function CompanySettings() {
  const saved = useCompany();
  const [draft, setDraft] = useState<Company | null>(null);
  return (
    <Section title="Dane firmy" description="Na górze wycen, protokołów i rozliczeń oraz jako sprzedawca na fakturze. Numer konta trafia też do przypomnień o zapłacie i zostaje tylko na tym urządzeniu.">
      <CompanyFields value={draft ?? saved} onChange={setDraft} onBlur={() => { if (draft) { saveCompany(draft); setDraft(null); } }} />
    </Section>
  );
}

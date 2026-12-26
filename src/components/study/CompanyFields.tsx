import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidNip } from "@/lib/ksef/nip";
import { BANK_ACCOUNT_MAX, COMPANY_NAME_MAX } from "@/lib/study/companyPrefs";
import type { Company } from "@/lib/study/company";

const FIELDS: readonly { key: keyof Company; label: string; placeholder: string; max: number; mode?: "numeric" | "tel"; auto?: string }[] = [
  { key: "name", label: "Nazwa firmy", placeholder: "np. Instalacje Kowalski", max: COMPANY_NAME_MAX, auto: "organization" },
  { key: "nip", label: "NIP", placeholder: "10 cyfr", max: 20, mode: "numeric" },
  { key: "address1", label: "Ulica i numer", placeholder: "np. Lipowa 5", max: 200, auto: "address-line1" },
  { key: "address2", label: "Kod i miejscowość", placeholder: "np. 30-001 Kraków", max: 200, auto: "address-line2" },
  { key: "phone", label: "Telefon", placeholder: "np. 600 100 200", max: 30, mode: "tel", auto: "tel" },
  { key: "account", label: "Numer konta", placeholder: "26 cyfr", max: BANK_ACCOUNT_MAX, mode: "numeric" },
];

/** Pola „Danych firmy”: te same w Ustawieniach i w oknie przy pierwszym dokumencie. */
export function CompanyFields({ value, onChange, onBlur, nameMissing = false }: {
  value: Company;
  onChange: (c: Company) => void;
  onBlur?: () => void;
  nameMissing?: boolean;
}) {
  const id = useId();
  const badNip = value.nip.trim() !== "" && !isValidNip(value.nip);
  const errorOf = (key: keyof Company) => (key === "nip" && badNip ? "Sprawdź NIP: cyfry się nie zgadzają." : key === "name" && nameMissing ? "Wpisz nazwę firmy." : null);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {FIELDS.map((f) => {
        const error = errorOf(f.key);
        return (
          <div key={f.key} className="min-w-0 space-y-1">
            <Label htmlFor={`${id}-${f.key}`} className="text-xs text-muted-foreground">{f.label}</Label>
            <Input id={`${id}-${f.key}`} data-company={f.key} value={value[f.key]} maxLength={f.max} inputMode={f.mode} autoComplete={f.auto ?? "off"} placeholder={f.placeholder}
              aria-invalid={error !== null} aria-describedby={error ? `${id}-${f.key}-error` : undefined}
              onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} onBlur={onBlur} className="coarse:h-11" />
            {error && <p id={`${id}-${f.key}-error`} role="alert" className="text-xs text-destructive-ink">{error}</p>}
          </div>
        );
      })}
    </div>
  );
}

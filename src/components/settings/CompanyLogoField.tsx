import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { logoFromFile, setCompanyLogo, useCompanyLogo } from "@/lib/study/companyLogo";

/** Logo firmy w „Danych firmy”: wybór obrazu, podgląd na białej kartce jak w PDF i usunięcie z „Cofnij”. */
export function CompanyLogoField() {
  const logo = useCompanyLogo();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  function save(url: string) {
    if (setCompanyLogo(url)) return true;
    toast.error("Nie udało się zapisać logo", { description: "W pamięci przeglądarki brakuje miejsca." });
    return false;
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const url = await logoFromFile(file);
      if (!url) toast.error("Nie udało się otworzyć tego obrazu", { description: "Wybierz plik PNG albo JPG." });
      else if (save(url)) toast.success("Logo będzie na górze dokumentów");
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    const prev = logo;
    if (save("")) toast("Usunięto logo", { action: { label: "Cofnij", onClick: () => { save(prev); } } });
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="company-logo">
      {/* Biała kartka w obu motywach: tak logo wyjdzie na wydruku. */}
      {logo && <img src={logo} alt="Logo firmy" className="h-14 max-w-40 rounded-control border border-border bg-white object-contain p-1" />}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" data-testid="company-logo-input"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); }} />
      <Button type="button" variant="outline" className="gap-1.5 coarse:h-11" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus className="size-4" aria-hidden />
        {busy ? "Wczytuję…" : logo ? "Zmień logo" : "Dodaj logo"}
      </Button>
      {logo && (
        <Button type="button" variant="ghost" size="icon" className="coarse:size-11" aria-label="Usuń logo" onClick={remove}>
          <Trash2 className="size-4" />
        </Button>
      )}
    </div>
  );
}

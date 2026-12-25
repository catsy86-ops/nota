import { useState } from "react";
import { Trash2, Plus } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import type { CompanyPricing } from "@/lib/pricing";
import { addPricingItem, removePricingItem } from "@/lib/pricing";
import { priceWithUnit, WORK_UNITS } from "@/lib/units";
import { defaultTrade } from "@/lib/study/tradePrefs";
import { tradePack } from "@/lib/study/trades/registry";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface PricingManagerProps {
  pricing: CompanyPricing;
  onUpdate: (pricing: CompanyPricing) => void;
}

export function PricingManager({ pricing, onUpdate }: PricingManagerProps) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  const [pointType, setPointType] = useState(() => (defaultTrade() === "elektryk" ? "E-4" : "H-4"));

  function add() {
    if (!name.trim() || !price || parseFloat(price) < 0) {
      toast.error("Wpisz nazwę pozycji i cenę");
      return;
    }

    const updated = addPricingItem(pricing, name.trim(), parseFloat(price), pointType, unit);
    onUpdate(updated);
    setName("");
    setPrice("");
    toast.success("Pozycja dodana");
  }

  function remove(id: string) {
    const updated = removePricingItem(pricing, id);
    onUpdate(updated);
  }

  return (
    <div className="space-y-3">
      {/* Nazwa na całą szerokość; na telefonie cena z jednostką w jednym wierszu, rodzaj pod nimi — trzy kolumny po 92 px obcinały podpowiedzi. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Input
          aria-label="Nazwa pozycji cennika"
          placeholder={`np. ${tradePack(defaultTrade()).examples.laborItem}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
          className="col-span-2 text-sm sm:col-span-3"
        />
        <Input
          type="number"
          inputMode="decimal"
          aria-label="Cena w zł"
          placeholder="Cena (zł)"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          min="0"
          step="10"
          className="text-sm"
        />
        <Select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Cena za co">
          <option value="">za usługę</option>
          {WORK_UNITS.map((u) => <option key={u} value={u}>za {u}</option>)}
        </Select>
        <Select
          className="col-span-2 sm:col-span-1"
          value={pointType}
          onChange={(e) => setPointType(e.target.value)}
          aria-label="Rodzaj punktu"
        >
          <option value="H-4">H-4 (hydraulika)</option>
          <option value="E-4">E-4 (elektryka)</option>
          <option value="G-4">G-4 (CO)</option>
          <option value="sanitarny">Sanitarny</option>
          <option value="ogólny">Ogólny</option>
        </Select>
      </div>

      <Button onClick={add} size="sm" className="w-full coarse:h-11">
        <Plus className="mr-1 size-4" aria-hidden />
        Dodaj pozycję
      </Button>

      {pricing.items.length > 0 && (
        <ul className={cn(cardVariant("inset"), "space-y-2 p-2")}>
          {pricing.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between rounded-card bg-background px-3 py-2 text-sm">
              <div className="flex-1">
                <div className="font-medium">{item.name}</div>
                <div className="text-xs text-muted-foreground">{priceWithUnit(item.price, item.unit)} · {item.pointType}</div>
              </div>
              <Button
                type="button"
                onClick={() => remove(item.id)}
                aria-label={`Usuń z cennika: ${item.name}`}
                variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive-ink"
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import { useState } from "react";
import { Pencil, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DIET_KCAL_MAX, DIET_PROTEIN_MAX, DIET_TEXT_MAX, type MealFavorite } from "@/lib/diet/model";
import { editFavorite } from "@/lib/diet/store";
import { toastWithUndo } from "@/lib/undoToast";
import { amountText, parseAmountField } from "./dietFormat";
import { unpinWithUndo } from "./favoriteActions";

/**
 * Ulubione posiłki nad formularzem (C4.1): stuknięcie zapisuje posiłek, × odpina. CW5: „Popraw ulubione” zmienia
 * stuknięcie na edycję opisu, kalorii i białka.
 */
export function FavoriteMeals({ favorites, onLog }: { favorites: MealFavorite[]; onLog: (f: MealFavorite) => void }) {
  const [editing, setEditing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  if (favorites.length === 0) return null;
  const open = editing ? favorites.find((f) => f.id === openId) : undefined;

  return (
    <div className="space-y-2">
      <div role="group" aria-label={editing ? "Ulubione posiłki — stuknięcie otwiera poprawkę" : "Ulubione posiłki — stuknięcie zapisuje"} className="flex flex-wrap gap-1.5" data-testid="diet-favorites">
        {favorites.map((f) => (
          <span key={f.id} className="inline-flex max-w-72 items-stretch overflow-hidden rounded-full border border-primary/50 bg-primary/10 text-xs">
            <Button type="button" variant="ghost" size="chip" onClick={() => (editing ? setOpenId(openId === f.id ? null : f.id) : onLog(f))}
              aria-label={`${editing ? "Popraw" : "Zapisz"} ${f.text}`} aria-expanded={editing ? open?.id === f.id : undefined}
              className="min-w-0 rounded-none pl-2.5 pr-1.5 font-normal text-foreground hover:bg-primary/15 focus-visible:ring-inset focus-visible:ring-offset-0">
              {editing ? <Pencil className="text-primary-ink" aria-hidden /> : <Star className="fill-primary text-primary" aria-hidden />}
              <span className="truncate">{f.text}</span>
              {f.kcal !== undefined && <span className="shrink-0 text-muted-foreground">· {f.kcal} kcal</span>}
            </Button>
            <Button type="button" variant="ghost" size="chip" onClick={() => unpinWithUndo(f.id)} aria-label={`Odepnij: ${f.text}`}
              className="rounded-none border-l border-primary/30 px-1.5 text-muted-foreground hover:bg-primary/15 focus-visible:ring-inset focus-visible:ring-offset-0 coarse:min-w-9 coarse:px-1.5">
              <X aria-hidden />
            </Button>
          </span>
        ))}
        <Button type="button" variant="ghost" size="chip" className="text-muted-foreground" aria-pressed={editing} onClick={() => { setEditing(!editing); setOpenId(null); }}>
          {editing ? "Gotowe" : "Popraw ulubione"}
        </Button>
      </div>
      {open && <FavoriteEdit key={open.id} favorite={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function FavoriteEdit({ favorite, onClose }: { favorite: MealFavorite; onClose: () => void }) {
  const [text, setText] = useState(favorite.text);
  const [kcal, setKcal] = useState(amountText(favorite.kcal));
  const [protein, setProtein] = useState(amountText(favorite.protein));
  const kcalValue = parseAmountField(kcal, DIET_KCAL_MAX);
  const proteinValue = parseAmountField(protein, DIET_PROTEIN_MAX, 1);
  const valid = text.trim().length > 0 && kcalValue !== null && proteinValue !== null;

  const save = () => {
    if (!valid) return;
    const undo = editFavorite(favorite.id, { text, kcal: kcalValue ?? undefined, protein: proteinValue ?? undefined });
    if (!undo) { toast.error("Nie zapisano zmian", { description: "Taki posiłek jest już w ulubionych. Zmień nazwę." }); return; }
    onClose();
    toastWithUndo("Poprawiono ulubiony posiłek", undo, { description: text.trim() });
  };
  // Nie <form>: blok siedzi w formularzu posiłku, a zagnieżdżony form przejąłby wysłanie. Enter zapisuje tę poprawkę.
  const onKeyDown = (e: React.KeyboardEvent) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); save(); } };

  return (
    <div role="group" aria-label={`Poprawka ulubionego: ${favorite.text}`} className="space-y-2 rounded-field border border-border p-2" onKeyDown={onKeyDown} data-testid="favorite-edit">
      <Input aria-label="Nazwa ulubionego" maxLength={DIET_TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input inputMode="numeric" aria-label="Kalorie ulubionego (kcal)" aria-invalid={kcalValue === null} placeholder="kcal" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        <Input inputMode="decimal" aria-label="Białko ulubionego (g)" aria-invalid={proteinValue === null} placeholder="białko w g" value={protein} onChange={(e) => setProtein(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={!valid} className="coarse:h-11" onClick={save}>Zapisz ulubiony</Button>
        <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={onClose}>Anuluj</Button>
      </div>
    </div>
  );
}

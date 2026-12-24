import { useMemo, useRef, useState } from "react";
import { catalogFittings, catalogPipes, useCatalogPrefs } from "@/lib/study/catalog";
import { Copy, Mic, PackageX, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { useDictation } from "@/hooks/useDictation";
import { cn } from "@/lib/utils";
import { toastWithUndo } from "@/lib/undoToast";
import { setSiteShortages, useSiteDirectory, useStudySlice } from "@/lib/study/store";
import { pluralPl } from "@/lib/plural";
import type { SiteInfo } from "@/lib/study/sites";
import { currentAuthor, otherAuthor, useAuthor } from "@/lib/study/companyPrefs";
import { cardVariant } from "@/components/ui/card";
import {
  addShortage, bumpShortage, clearDelivered, frequentShortages, shortageSuggestions, dueDayValue, dueFromDayValue, nextStatus, removeShortage, setShortageDue, setShortagePlace, setShortageStatus, shortagePlaces,
  shortagesText, spokenShortageLabel, SHORTAGE_QTY_MAX, SHORTAGE_TEXT_MAX, SHORTAGES_MAX, STATUS_LABEL, type ShortageStatus,
} from "@/lib/study/shortages";
import { useSitePoints } from "@/lib/study/pointsStore";
import { pointType } from "@/lib/study/points";
import { useLatestRef } from "@/hooks/useLatestRef";
import { sitePack, tradeOf, tradePack } from "@/lib/study/trades/registry";

const STATUS_CLASS: Record<ShortageStatus, string> = {
  // Czerwień, nie ostrzeżenie: w motywie bursztyn (kolor główny) i ostrzeżenie są prawie tym samym kolorem,
  // a „Brakuje” musi odróżniać się od „Zamówione” na pierwszy rzut oka.
  missing: "border-destructive/50 bg-destructive/10 text-destructive-ink",
  ordered: "border-primary/40 bg-primary/10 text-primary-ink",
  delivered: "border-success-ink/40 bg-success/10 text-success-ink",
};

/**
 * Braki materiału w karcie budowy: dowolna pozycja z ilością („Rura PEX 16 — 50 m”). Stuknięcie
 * w status przełącza brakuje → zamówione → dostarczone. „Kopiuj” daje tekst dla dostawcy albo szefa;
 * niedostarczone idą też do raportu budowy.
 */
export function SiteShortagesPanel({ site }: { site: SiteInfo }) {
  /** H5.1: imię na tym urządzeniu — swoich braków nie podpisujemy. */
  const me = useAuthor();
  const list = site.shortages ?? [];
  // Pozycje ponad limit od innego urządzenia: nie są widoczne (zostają najstarsze), więc mówimy o tym wprost.
  const dropped = useStudySlice((s) => s.shortagesDropped?.[site.id] ?? 0);
  const { rooms, points } = useSitePoints(site.id);
  const places = useMemo(() => shortagePlaces(rooms, points.map((p) => ({ room: p.room, label: pointType(p.type).label }))), [rooms, points]);
  const [text, setText] = useState("");
  const [qty, setQty] = useState("");
  // Fokus wraca do pola dodawania po usunięciu (wiersz znika); komunikat dla czytnika po zmianie statusu.
  const addRef = useRef<HTMLInputElement>(null);
  const [announce, setAnnounce] = useState("");
  const missing = list.filter((s) => s.status === "missing").length;
  const ordered = list.filter((s) => s.status === "ordered").length;
  // Ten sam podział co „Braki N” na karcie budowy (SiteHome, SiteTallyBar): tam liczy się tylko „brakuje”.
  const openLabel = [missing > 0 ? `${missing} brakuje` : null, ordered > 0 ? `${ordered} w drodze` : null].filter(Boolean).join(" · ");
  // P1.4: częste pozycje ze wszystkich budów — „+1” jednym stuknięciem, bez klawiatury.
  const dir = useSiteDirectory();
  // B2.8: na pierwszej budowie (mało historii) pigułki uzupełnia katalog: dwie długości i materiał w sztukach.
  // Historia i katalog tylko z branży tej budowy — elektryk nie zamawia rur.
  const prefs = useCatalogPrefs();
  const trade = tradeOf(site);
  const frequent = useMemo(() => {
    const { pieceGroups, lengthGroups } = tradePack(trade).material;
    const lengths = lengthGroups?.[0].items ?? catalogPipes(prefs.system);
    // Z grup po jednej pozycji: puszka, gniazdo, wyłącznik, złączka — a nie cztery puszki.
    const pieces = pieceGroups?.map((g) => g.items[0]) ?? catalogFittings(prefs.system, prefs.size);
    return shortageSuggestions(frequentShortages(dir.filter((x) => tradeOf(x) === trade).map((x) => x.shortages ?? [])), [...lengths.slice(0, 2), ...pieces]);
  }, [dir, trade, prefs.system, prefs.size]);
  const open = missing + ordered;
  const delivered = list.length - open;

  // Wynik mowy od razu idzie do listy: ref, żeby dwa wyniki z rzędu nie gubiły się między renderami.
  const listRef = useLatestRef(list);
  const dictation = useDictation((spoken) => {
    const label = spokenShortageLabel(spoken);
    if (!label) return;
    const cur = listRef.current;
    const next = addShortage(cur, label, "", Date.now(), undefined, currentAuthor());
    if (next.length === cur.length) { toast("Nie udało się dodać braku", { id: "shortage-dictation", description: `Rozpoznano: „${spoken}”.` }); return; }
    listRef.current = next;
    setSiteShortages(site.id, next, cur);
    haptic("success");
    toast.success(`Dodano brak: ${label}`, { id: "shortage-dictation" });
  });

  function add() {
    const next = addShortage(list, text, qty, Date.now(), undefined, currentAuthor());
    if (next.length === list.length && next.every((s, i) => s.qty === list[i]?.qty)) return;
    setSiteShortages(site.id, next, list);
    setText("");
    setQty("");
    haptic("tap");
  }

  function bump(label: string) {
    // eslint-disable-next-line react-hooks/purity -- obsługa kliknięcia, nie render (fałszywy alarm reguły)
    const next = bumpShortage(list, label, Date.now(), undefined, currentAuthor());
    if (next.length === list.length && next.every((s, i) => s.qty === list[i]?.qty)) return;
    setSiteShortages(site.id, next, list);
    haptic("success");
    const item = next.find((s) => s.status !== "delivered" && s.text.toLocaleLowerCase("pl") === label.toLocaleLowerCase("pl"));
    setAnnounce(item?.qty ? `${item.text}: ${item.qty}` : `Dodano brak: ${label}`);
    toastWithUndo(item?.qty ? `Dodano brak: ${item.text} · ${item.qty}` : `Dodano brak: ${label}`, () => setSiteShortages(site.id, list, next));
  }

  function cycle(id: string) {
    const item = list.find((s) => s.id === id);
    if (!item) return;
    const status = nextStatus(item.status);
    haptic(status === "delivered" ? "success" : "selection");
    setAnnounce(`${item.text}: ${STATUS_LABEL[status]}`);
    setSiteShortages(site.id, setShortageStatus(list, id, status, Date.now()), list);
  }

  function setDue(id: string, value: string) {
    setSiteShortages(site.id, setShortageDue(list, id, dueFromDayValue(value)), list);
  }

  function remove(id: string) {
    const before = list;
    const after = removeShortage(list, id);
    const label = list.find((s) => s.id === id)?.text ?? "pozycję";
    setSiteShortages(site.id, after, before);
    requestAnimationFrame(() => addRef.current?.focus());
    toastWithUndo(`Usunięto „${label}”`, () => setSiteShortages(site.id, before, after));
  }

  function clear() {
    const before = list;
    const after = clearDelivered(list);
    setSiteShortages(site.id, after, before);
    toastWithUndo(`Wyczyszczono dostarczone: ${delivered}`, () => setSiteShortages(site.id, before, after));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(shortagesText(site.name, list));
      haptic("tap");
      toast.success("Skopiowano listę braków");
    } catch {
      toast.error("Nie udało się skopiować", { description: "Przeglądarka nie dała dostępu do schowka." });
    }
  }

  return (
    <section aria-label="Braki materiału" data-testid="site-shortages" className={cn(cardVariant(), "space-y-2 p-3")}>
      <p role="status" className="sr-only">{announce}</p>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 section-caps">
          <PackageX className="size-3.5" aria-hidden />Braki materiału
        </h3>
        {openLabel && <span className="font-mono text-xs tabular-nums text-muted-foreground" data-testid="site-shortages-open">{openLabel}</span>}
      </div>

      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">Dopisz, czego brakuje — trafi do raportu dla szefa.</p>
      ) : (
        <ul className="space-y-1">
          {list.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-1.5 gap-y-1" data-shortage-status={s.status}>
              {/* Na 390 px pole daty ściskało nazwę do dwóch słów w wierszu — przy braku miejsca data, status i usuń schodzą razem pod nazwę. */}
              <span className={cn("min-w-40 flex-1 text-sm", s.status === "delivered" && "text-muted-foreground line-through decoration-muted-foreground/50")}>
                {s.text}{s.qty && <span className="text-muted-foreground"> · {s.qty}</span>}
                {otherAuthor(s.by, me) && <span className="text-2xs text-muted-foreground" data-testid="shortage-by"> · {s.by}</span>}
                {(places.length > 0 || s.place) && s.status !== "delivered" && (
                  <Select
                    value={s.place ?? ""}
                    onChange={(e) => { haptic("selection"); setSiteShortages(site.id, setShortagePlace(list, s.id, e.target.value), list); }}
                    aria-label={`Miejsce: ${s.text}`}
                    className="-ml-1 block h-auto truncate border-0 bg-transparent px-1 py-0.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <option value="">Miejsce: cała budowa</option>
                    {s.place && !places.includes(s.place) && <option value={s.place}>{s.place}</option>}
                    {places.map((p) => <option key={p} value={p}>{p}</option>)}
                  </Select>
                )}
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-1.5">
                {s.status === "ordered" && (
                  <input
                    type="date"
                    value={dueDayValue(s.due)}
                    onChange={(e) => setDue(s.id, e.target.value)}
                    aria-label={`Data dostawy: ${s.text}`}
                    title="Data dostawy"
                    className="h-8 w-34 shrink-0 rounded-field border border-input bg-background px-1.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
                  />
                )}
                <button
                  type="button"
                  onClick={() => cycle(s.id)}
                  aria-label={`${s.text}: ${STATUS_LABEL[s.status]}. Zmień status`}
                  className={cn("pressable shrink-0 rounded-full border px-2 py-0.5 text-2xs font-medium coarse:min-h-11 coarse:px-3", STATUS_CLASS[s.status])}
                >
                  {STATUS_LABEL[s.status]}
                </button>
                <Button
                  type="button"
                  onClick={() => remove(s.id)}
                  aria-label={`Usuń brak: ${s.text}`}
                  variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground"
                >
                  <X className="size-3.5" aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {dropped > 0 && (
        <p role="status" className="text-xs text-warning-ink">Ponad {SHORTAGES_MAX} braków: {dropped} {pluralPl(dropped, ["brak", "braki", "braków"])} nie widać — najpierw chowają się dostarczone, potem najstarsze. Usuń zbędne pozycje, żeby wróciły.</p>
      )}
      {list.length >= SHORTAGES_MAX && (
        <p className="ui-hint">Lista pełna ({SHORTAGES_MAX}). Usuń dostarczone, żeby dodać nowe braki.</p>
      )}
      {list.length < SHORTAGES_MAX && frequent.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Częste braki" data-testid="shortage-quick">
          {frequent.map((label) => (
            <Button
              key={label}
              type="button"
              variant="chip" size="chip-md"
              onClick={() => bump(label)}
              aria-label={`+1: ${label}`}
              data-quick-shortage
              className="max-w-full gap-1 text-sm"
            >
              <Plus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /><span className="truncate">{label}</span>
            </Button>
          ))}
        </div>
      )}
      {list.length < SHORTAGES_MAX && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input
            ref={addRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={SHORTAGE_TEXT_MAX}
            placeholder={`Czego brakuje, np. ${sitePack(site).examples.shortage}`}
            aria-label="Czego brakuje"
            autoComplete="off"
            className="h-9 min-w-0 flex-1 rounded-field border border-input bg-background px-2.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 phone:basis-full sm:text-sm"
          />
          <input
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            maxLength={SHORTAGE_QTY_MAX}
            placeholder="Ile"
            aria-label="Ile"
            autoComplete="off"
            className="h-9 w-20 shrink-0 rounded-field phone:min-w-0 phone:flex-1 border border-input bg-background px-2.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
          />
          {dictation.supported && (
            <button
              type="button"
              onClick={() => { haptic("tap"); dictation.toggle(); }}
              aria-pressed={dictation.listening}
              aria-label={dictation.listening ? "Zakończ dyktowanie braku" : "Dyktuj brak"}
              title="Powiedz np. „dokupić trójnik fi 32”"
              className={cn("pressable grid size-9 shrink-0 place-items-center rounded-field border coarse:size-11", dictation.listening ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted")}
            >
              <Mic className={cn("size-4", dictation.listening && "animate-pulse")} aria-hidden />
            </button>
          )}
          <Button
            type="submit"
            disabled={!text.trim()}
            aria-label="Dodaj brak"
            variant="outline" size="icon" className="shrink-0 text-muted-foreground"
          >
            <Plus className="size-4" aria-hidden />
          </Button>
        </form>
      )}

      {list.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copy} disabled={open === 0} className="coarse:h-11">
            <Copy className="mr-1.5 size-4" aria-hidden />Kopiuj braki
          </Button>
          {delivered > 0 && (
            <Button variant="ghost" size="sm" onClick={clear} className="text-muted-foreground coarse:h-11">
              Wyczyść dostarczone ({delivered})
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

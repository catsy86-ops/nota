import { dateDMonY } from "@/lib/dateFormat";
import { useMemo, useState } from "react";
import { HardHat, ImagePlus, Plus, Ruler, Search, Spline, Trash } from "lucide-react";
import { DelayedSpinner } from "@/components/DelayedSpinner";
import { EmptyIllustration } from "@/components/EmptyIllustration";
import { StatusPanel } from "@/components/StatusPanel";
import { useIsMobile } from "@/hooks/use-mobile";
import { PageActions } from "@/components/PageActions";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import type { PlanImage } from "@/lib/plans/model";
import { usePlanImageUrl } from "./usePlanImageUrl";
import { metersPerPixel } from "@/lib/plans/geometry";
import { removePlan, restorePlan } from "@/lib/plans/plansStore";
import type { PlanData } from "@/lib/plans/yPlans";
import { fold } from "@/lib/fold";
import { pluralPl } from "@/lib/plural";
import { useSiteDirectory } from "@/lib/study/studyProjection";
import { toastWithUndo } from "@/lib/undoToast";
import { cn } from "@/lib/utils";

const dateLabel = (at: number) => dateDMonY(new Date(at));

const EMPTY_STEPS = [
  { Icon: ImagePlus, title: "Zrzut planu", text: "Zrób zrzut ekranu w DWG FastView i dodaj go przyciskiem poniżej." },
  { Icon: Ruler, title: "Skala", text: "Zaznacz jeden znany wymiar, np. ścianę 4,25 m." },
  { Icon: Spline, title: "Trasy", text: "Poprowadź rury albo wskaż ich kolor — długości policzą się w metrach." },
] as const;

type Sort = "recent" | "name";
const SORTS: { value: Sort; label: string }[] = [
  { value: "recent", label: "Ostatnie" },
  { value: "name", label: "Nazwa" },
];
const byName = new Intl.Collator("pl");
/** Szukanie i sortowanie pojawiają się dopiero przy tylu analizach — przy dwóch-trzech tylko zajmują miejsce. */
const TOOLS_FROM = 4;

/**
 * Lista analiz: miniatura, nazwa, przypięta budowa, liczba tras, stan skali. Stuknięcie otwiera edytor.
 * `loaded` — dokument wczytał się z dysku; wcześniej pusta lista nie znaczy „brak analiz” (plan końcowy P1).
 */
export function PlansList({ plans, loaded, onOpen, onNew }: { plans: PlanData[]; loaded: boolean; onOpen: (pid: string) => void; onNew: () => void }) {
  const mobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const siteDir = useSiteDirectory();
  const sites = useMemo(() => new Map(siteDir.map((x) => [x.id, x.name])), [siteDir]);

  // Szukanie działa tylko, gdy jego pole jest widoczne — po spadku poniżej progu nie zostaje ukryty filtr bez możliwości wyczyszczenia.
  const tools = plans.length >= TOOLS_FROM;
  // Kolejność zależy tylko od listy i wyboru — „Ostatnie” to już porządek z `usePlans` (`lastEdit` malejąco).
  const ordered = useMemo(() => (tools && sort === "name" ? [...plans].sort((a, b) => byName.compare(a.project.name, b.project.name)) : plans), [plans, sort, tools]);
  // Szukanie bez ogonków i wielkości liter („lazienka” znajdzie „Łazienka”), jak w innych działach (`fold`).
  const shown = useMemo(() => {
    const q = tools ? fold(query.trim()) : "";
    if (!q) return ordered;
    return ordered.filter((d) => fold(d.project.name).includes(q) || (d.project.siteId !== undefined && fold(sites.get(d.project.siteId) ?? "").includes(q)));
  }, [ordered, query, sites, tools]);

  function remove(d: PlanData) {
    const entries = removePlan(d.project.id);
    if (entries) toastWithUndo(`Usunięto analizę „${d.project.name}”`, () => restorePlan(entries));
  }

  const newButton = <Button size="sm" onClick={onNew} className="pressable shrink-0 coarse:h-11"><Plus className="mr-1.5 size-4" aria-hidden />Nowa analiza</Button>;

  return (
    <section aria-label="Analizy planów" className="space-y-3" data-testid="plans-list">
      {/* Opis działu jest w główce (`ViewTitle`), „Nowa analiza” w jej akcjach (nowy plan 1.1); na telefonie nad listą, bo w główce obok branży i narzędzi spadał do nowej linii i przesuwał zakładki (U2.2). */}
      {mobile ? <div className="flex justify-end">{newButton}</div> : <PageActions>{newButton}</PageActions>}
      {plans.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {shown.length < plans.length && `${shown.length} z `}{plans.length} {pluralPl(plans.length, ["analiza", "analizy", "analiz"])}
        </p>
      )}
      {tools && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1 sm:max-w-sm">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj po nazwie albo budowie" aria-label="Szukaj analiz" className="pl-9 coarse:h-11" />
          </div>
          <Segmented label="Kolejność" options={SORTS} value={sort} onChange={setSort} className="grid-cols-2" />
        </div>
      )}

      {plans.length === 0 && !loaded ? (
        // Dokument jeszcze się wczytuje — kółko po 300 ms zamiast mignięcia „Nie masz jeszcze analiz”.
        <div className="grid min-h-40 place-items-center" role="status" aria-label="Wczytuję analizy"><DelayedSpinner active className="size-6 text-muted-foreground" /></div>
      ) : plans.length === 0 ? (
        // Pusty stan jako trzy kroki (plan wyglądu, Faza 7): to prawdziwa kolejność pracy, więc numeracja coś mówi.
        // Ramka, szkic i tytuł ze `StatusPanel` jak w innych działach (nowy plan 2.5); akcja wprost pod krokami (P1).
        <StatusPanel size="inline" className="p-5 sm:p-6" art={<EmptyIllustration view="plans" />} title="Nie masz jeszcze analiz">
          <ol className="mt-4 grid gap-3 text-left sm:grid-cols-3 sm:gap-4">
            {EMPTY_STEPS.map(({ Icon, title, text }, i) => (
              <li key={title} className="flex gap-3 sm:flex-col sm:gap-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground" aria-hidden>
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium"><span className="font-mono text-muted-foreground">{i + 1}.</span> {title}</p>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Button type="button" variant="outline" onClick={onNew} className="pressable mt-5 coarse:h-11"><ImagePlus className="mr-1.5 size-4" aria-hidden />Dodaj pierwszy plan</Button>
        </StatusPanel>
      ) : shown.length === 0 ? (
        <div role="status"><StatusPanel size="inline" tone="no-results" title={<>Żadna analiza nie pasuje do „{query.trim()}”.</>} /></div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((d) => {
            const scaled = metersPerPixel(d.calibration) !== null;
            const site = d.project.siteId ? sites.get(d.project.siteId) : undefined;
            return (
              <li key={d.project.id} className="relative">
                {/* Cała karta otwiera analizę (`Card` interaktywna); kosz stoi obok przycisku, nie w nim. */}
                <button type="button" onClick={() => onOpen(d.project.id)} className={cn(cardVariant("interactive"), "block w-full overflow-hidden text-left")}>
                  <PlanThumb image={d.project.work ?? d.project.image} />
                  <span className="block space-y-0.5 border-t border-border/60 px-3 py-2 pr-14">
                    <span className="block truncate font-medium">{d.project.name}</span>
                    {site && (
                      <span className="flex items-center gap-1 truncate text-xs text-muted-foreground" data-testid="plan-site">
                        <HardHat className="size-3.5 shrink-0" aria-hidden /><span className="sr-only">Budowa: </span><span className="truncate">{site}</span>
                      </span>
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {d.routes.length} {pluralPl(d.routes.length, ["trasa", "trasy", "tras"])} · {scaled ? "skala ustawiona" : "bez skali"} · {dateLabel(d.lastEdit)}
                    </span>
                  </span>
                </button>
                <Button type="button" onClick={() => remove(d)} aria-label={`Usuń analizę ${d.project.name}`}
                  variant="ghost" size="icon" className="absolute bottom-1.5 right-1.5 size-10 text-muted-foreground hover:text-destructive-ink coarse:size-11">
                  <Trash className="size-4" aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Miniatura analizy — obraz dopiero po sprawdzeniu bajtów (`usePlanImageUrl`). */
function PlanThumb({ image }: { image: PlanImage }) {
  const url = usePlanImageUrl(image);
  if (url && url !== "bad") return <img src={url} alt="" className="aspect-[16/9] w-full bg-white object-contain" loading="lazy" decoding="async" />;
  return <span aria-hidden className="block aspect-[16/9] w-full bg-muted/60" />;
}

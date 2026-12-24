import { cardVariant } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  ACHIEVEMENTS,
  computeStats,
  mergeWithPersisted,
  usePersistedAchievements,
  resetAchievements,
  computeDailyActivityCounts,
  activityLastNDays,
  parseDayKey,
} from "@/lib/achievements";
import type { Note } from "@/hooks/useNotes";
import { Trophy, StickyNote, Pin, Tag, FolderOpen, SquareCheckBig, RotateCcw, Flame, Network } from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { notePath } from "@/lib/viewRoute";
import { takeLinkGraphRequest } from "@/lib/graphRequest";

// Graf wchodzi dopiero po otwarciu zakładki — Statystyki same go nie potrzebują.
const NoteGraph = lazyPart(() => import("@/components/NoteGraph"));
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { toast } from "sonner";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { ChartFrame } from "@/components/ui/chart-frame";
import { CHART_TOOLTIP_STYLE } from "@/components/ui/chart-style";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  notes: Note[];
  archivedNotes: Note[];
  allLabels: string[];
  folders: { id: string }[];
}

export function StatsDialog({ open, onOpenChange, notes, archivedNotes, allLabels, folders }: Props) {
  // Paleta („Graf powiązań”) otwiera te same Statystyki od razu na grafie.
  const [tab, setTab] = useState<"stats" | "graph">(() => (takeLinkGraphRequest() ? "graph" : "stats"));
  const navigate = useNavigate();
  const graphNotes = useMemo(() => [...notes, ...archivedNotes], [notes, archivedNotes]);
  const persisted = usePersistedAchievements();
  const live = computeStats(notes, archivedNotes, allLabels, folders);
  const { effective } = mergeWithPersisted(live);
  const unlockedIds = persisted.unlockedAt;
  const unlocked = ACHIEVEMENTS.filter((a) => a.progress(effective) >= 1).length;

  const dailyCounts = computeDailyActivityCounts(notes, archivedNotes);
  const activity = activityLastNDays(dailyCounts, 14);

  const tiles = [
    { icon: StickyNote, label: "Notatki", value: effective.totalNotes },
    { icon: Pin, label: "Przypięte", value: effective.pinnedNotes },
    { icon: Tag, label: "Etykiety", value: effective.totalLabels },
    { icon: FolderOpen, label: "Foldery", value: effective.totalFolders },
    { icon: SquareCheckBig, label: "Ukończone listy", value: effective.checklistsCompleted },
    { icon: Trophy, label: "Odznaki", value: `${unlocked}/${ACHIEVEMENTS.length}` },
  ];

  // Zamiast `window.confirm` (plan 3.2): wspólny wygląd okna i działanie w PWA na iOS, gdzie `confirm` bywa blokowany.
  const [resetAsk, setResetAsk] = useState(false);
  function doReset() {
    setResetAsk(false);
    resetAchievements();
    toast.success("Postępy zresetowane");
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-dialog overflow-y-auto", tab === "graph" ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trophy className="size-5 text-primary-ink" /> Statystyki i osiągnięcia
          </DialogTitle>
          <DialogDescription>Twoje postępy — zapisywane lokalnie</DialogDescription>
        </DialogHeader>

        {/* `contents` i siatka w panelach: odstępy daje nadal siatka okna. */}
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="contents">
        <TabsList variant="plain" aria-label="Widok statystyk" className="flex gap-1 rounded-field bg-muted/50 p-1">
          {([["stats", "Osiągnięcia", Trophy], ["graph", "Graf powiązań", Network]] as const).map(([id, label, Icon]) => (
            <TabsTrigger
              key={id}
              value={id}
              variant="plain"
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-control px-2 py-1.5 text-xs font-medium transition-colors",
                tab === id ? "bg-background text-foreground shadow-elevation-1" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" aria-hidden /> {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="graph" className="mt-0 min-w-0">
          <Suspense fallback={<div className="h-64 rounded-card bg-muted/30" />}>
            <NoteGraph
              notes={graphNotes}
              onOpenNote={(id) => { onOpenChange(false); navigate(notePath(id)); }}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="stats" className="mt-0 grid grid-cols-[minmax(0,1fr)] gap-4">

        <div className="grid grid-cols-3 gap-2 pt-2">
          {tiles.map((t) => (
            <div key={t.label} className={cn(cardVariant("inset"), "p-3 text-center")}>
              <t.icon className="size-4 mx-auto text-primary-ink mb-1" />
              <p className="text-lg font-display font-bold">{t.value}</p>
              <p className="ui-hint">{t.label}</p>
            </div>
          ))}
        </div>

        <div className={cn(cardVariant("inset"), "flex items-center gap-3 mt-3 p-3")}>
          <Flame className={`size-6 shrink-0 ${live.currentStreak > 0 ? "text-warning-ink" : "text-muted-foreground"}`} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">
              {live.currentStreak > 0
                ? `${live.currentStreak} ${live.currentStreak === 1 ? "dzień" : "dni"} z rzędu`
                : "Brak aktywnej passy"}
            </p>
            <p className="ui-hint">Najdłuższa passa: {effective.longestStreak} dni</p>
          </div>
        </div>

        <ChartFrame
          className="pt-3"
          title="Aktywność"
          value={activity.reduce((sum, d) => sum + d.count, 0)}
          range="ostatnie 14 dni"
          plotClassName={cn(cardVariant("inset"), "h-24 p-2")}
          table={
            <table className="w-full tabular-nums">
              <caption className="sr-only">Aktywność w ostatnich 14 dniach</caption>
              <thead><tr><th scope="col" className="text-left font-medium">Dzień</th><th scope="col" className="text-right font-medium">Aktywność</th></tr></thead>
              <tbody>
                {activity.map((d) => (
                  <tr key={d.date}><td>{format(parseDayKey(d.date), "EEEEEE d.MM", { locale: pl })}</td><td className="text-right">{d.count}</td></tr>
                ))}
              </tbody>
            </table>
          }
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={activity}>
              <XAxis
                dataKey="date"
                tickFormatter={(d: string) => format(parseDayKey(d), "d.MM")}
                tick={{ fontSize: 10 }}
                interval={2}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                labelFormatter={(d: string) => format(parseDayKey(d), "d MMM yyyy", { locale: pl })}
                formatter={(v: number) => [v, "aktywność"]}
                contentStyle={CHART_TOOLTIP_STYLE}
              />
              <Bar dataKey="count" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>

        <div className="pt-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="ui-hint font-semibold">Odznaki</p>
            <Button variant="ghost" size="sm" onClick={() => setResetAsk(true)} className="h-7 text-xs gap-1.5 text-muted-foreground hover:text-destructive-ink">
              <RotateCcw className="size-3.5" /> Resetuj
            </Button>
          </div>
          {ACHIEVEMENTS.map((a, i) => {
            const p = a.progress(effective);
            const done = p >= 1;
            const unlockedAt = unlockedIds[a.id];
            return (
              <div
                key={a.id}
                style={{ "--i": i } as React.CSSProperties}
                className={`chip-slide flex items-center gap-3 rounded-card border px-3 py-2 ${done ? "border-primary/40 bg-primary/5" : "border-border/60 bg-muted/20"}`}
              >
                <span className={`text-2xl ${done ? "" : "grayscale opacity-50"}`}>{a.emoji}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{a.title}</p>
                  <p className="ui-hint">{a.description}</p>
                  <Progress value={p * 100} className="h-1.5 mt-1.5" />
                  {done && unlockedAt && (
                    <p className="text-2xs text-primary-ink/80 mt-1">
                      Zdobyto {format(unlockedAt, "d MMM yyyy", { locale: pl })}
                    </p>
                  )}
                </div>
                {done && <span className="text-xs font-bold text-primary-ink">✓</span>}
              </div>
            );
          })}
        </div>
        </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
    <AlertDialog open={resetAsk} onOpenChange={setResetAsk}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Zresetować odznaki i postępy?</AlertDialogTitle>
          <AlertDialogDescription>Zresetować wszystkie odznaki i postępy? Tej operacji nie można cofnąć.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Anuluj</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={doReset}>Zresetuj</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

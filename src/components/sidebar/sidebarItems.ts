import type { ElementType } from "react";
import { StickyNote, Archive, Bell, Trash, Calendar, CalendarRange, BriefcaseBusiness, HardHat, HandCoins, Inbox, Dumbbell, Shapes } from "lucide-react";
import type { View } from "@/hooks/useFilteredNotes";
import { viewLabel, type ViewGroup } from "@/lib/viewMeta";

/** Grupy paska bocznego (PW-4, plan Powłoki 2.1). `archiwum` to dół paska bez nagłówka. */
/** Grupy z `viewMeta` — ta sama, której używa główka kartki (`ViewTitle`). */
export type SidebarGroupKey = ViewGroup;

export interface SidebarItem {
  icon: ElementType;
  label: string;
  view: View;
  group: SidebarGroupKey;
  count?: number;
  /** Licznik oznacza coś pilnego (np. zaległe przypomnienia). */
  alert?: boolean;
}

export const SIDEBAR_GROUP_LABELS: Record<SidebarGroupKey, string> = {
  codziennie: "Codziennie",
  praca: "Praca",
  osobiste: "Osobiste",
  archiwum: "",
};

/** Działy w pasku bocznym; liczniki tylko przy tym, co wymaga uwagi (Skrzynka, zaległe przypomnienia, Kosz). */
export function sidebarItems(counts: { inbox: number; overdue: number; trash: number }, extra: { canvas?: boolean } = {}): SidebarItem[] {
  return [
    { icon: StickyNote, label: viewLabel("notes"), view: "notes", group: "codziennie" },
    { icon: Inbox, label: viewLabel("inbox"), view: "inbox", group: "codziennie", count: counts.inbox },
    { icon: Calendar, label: viewLabel("today"), view: "today", group: "codziennie" },
    { icon: Bell, label: viewLabel("reminders"), view: "reminders", group: "codziennie", count: counts.overdue, alert: true },
    { icon: CalendarRange, label: viewLabel("calendar"), view: "calendar", group: "codziennie" },
    // Faza 8: za flagą „Kanwa”.
    ...(extra.canvas ? [{ icon: Shapes, label: viewLabel("canvas"), view: "canvas" as View, group: "codziennie" as const }] : []),
    { icon: BriefcaseBusiness, label: viewLabel("shifts"), view: "shifts", group: "praca" },
    { icon: HardHat, label: viewLabel("study"), view: "study", group: "praca" },
    { icon: HandCoins, label: viewLabel("debts"), view: "debts", group: "osobiste" },
    { icon: Dumbbell, label: viewLabel("cwiczenia"), view: "cwiczenia", group: "osobiste" },
    // NP-4 (plan 3.7): Archiwum i Kosz na końcu grupy „Osobiste”.
    { icon: Archive, label: viewLabel("archive"), view: "archive", group: "osobiste" },
    { icon: Trash, label: viewLabel("trash"), view: "trash", group: "osobiste", count: counts.trash },
  ];
}

/** Pozycje w kolejności grup; pusta grupa znika. */
export function groupSidebarItems(items: SidebarItem[]): { key: SidebarGroupKey; label: string; items: SidebarItem[] }[] {
  const order: SidebarGroupKey[] = ["codziennie", "praca", "osobiste", "archiwum"];
  return order
    .map((key) => ({ key, label: SIDEBAR_GROUP_LABELS[key], items: items.filter((i) => i.group === key) }))
    .filter((g) => g.items.length > 0);
}

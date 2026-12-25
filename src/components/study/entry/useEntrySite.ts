import { useEffect, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import { suggestSites } from "@/lib/study/journalView";
import { siteKey } from "@/lib/study/sites";
import { setSite } from "@/lib/study/store";
import { patchJournalEditForm } from "@/lib/study/entrySheet";
import { patchJournalDraft } from "@/lib/study/draft";
import type { EntryForm } from "./entryForm";

/**
 * Pole budowy w arkuszu wpisu: tekst w trakcie pisania trafia do Yjs (albo formularza edycji) dopiero przy
 * zatwierdzeniu (blur, Enter, pigułka, zapis wpisu) — jeden zapis zamiast zapisu przy każdym klawiszu.
 */
export function useEntrySite({ site, siteIdOf, editId, recentSites, reset, getForm, patch }: Pick<EntryForm, "getForm" | "patch"> & {
  site: string;
  /** Id karty budowy o tej nazwie — szkic pamięta budowę po id, więc zmiana nazwy go nie odrywa. */
  siteIdOf: (name: string) => string | undefined;
  /** Id edytowanego wpisu; `null` = nowy wpis. */
  editId: string | null;
  recentSites: readonly string[];
  /** Zmiana tej wartości (otwarcie, zamknięcie, inny wpis) zamyka pole. */
  reset: unknown;
}) {
  const [editingSite, setEditingSite] = useState(false);
  /** Budowa w chwili otwarcia pola — dopóki jej nie zmienisz, pigułki pokazują wszystkie ostatnie. */
  const [siteAtOpen, setSiteAtOpen] = useState("");
  const [siteText, setSiteText] = useState("");
  /** Niezatwierdzona budowa i tryb, w którym ją wpisano; `null` = pole zamknięte albo już zapisane. */
  const pendingSite = useRef<{ text: string; from: string; edit: string | null } | null>(null);

  useEffect(() => {
    // Arkusz zamknięty albo przełączony w trakcie pisania budowy: wpisana budowa zostaje w szkicu albo w niezapisanych
    // zmianach wpisu (po zapisie i po usunięciu wpisu `patchJournalEditForm` nic nie robi).
    const pending = pendingSite.current;
    pendingSite.current = null;
    if (pending && pending.text !== pending.from) {
      const moved = siteKey(pending.text) !== siteKey(pending.from) ? { stage: null, point: undefined } : {};
      if (pending.edit) patchJournalEditForm({ site: pending.text, ...moved }, pending.edit);
      else { setSite(pending.text); patchJournalDraft({ site: pending.text, siteId: siteIdOf(pending.text), ...moved }); }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- odczyt szkicu budowy z refa możliwy tylko poza renderem
    setEditingSite(false);
  }, [reset, siteIdOf]);

  function openSiteEditor() {
    setSiteAtOpen(site);
    setSiteText(site);
    pendingSite.current = { text: site, from: site, edit: editId };
    setEditingSite(true);
  }

  function onSiteText(t: string) {
    setSiteText(t);
    pendingSite.current = { text: t, from: siteAtOpen, edit: editId };
  }

  function writeSite(next: string) {
    pendingSite.current = null;
    // Punkt i etap należą do poprzedniej budowy — przy innej zostałyby cudzym punktem i etapem we wpisie.
    if (siteKey(next) !== siteKey(site)) patch({ stage: null, ...(getForm().point ? { point: undefined } : {}) });
    if (editId) patchJournalEditForm({ site: next }, editId);
    else if (next !== site) {
      setSite(next);
      patchJournalDraft({ site: next, siteId: siteIdOf(next) });
    }
  }

  function commitSite() {
    if (pendingSite.current) writeSite(pendingSite.current.text);
    setEditingSite(false);
  }

  function pickSite(next: string) {
    writeSite(next);
    haptic("selection");
    setEditingSite(false);
  }

  const siteChips = editingSite
    ? suggestSites(recentSites, siteText === siteAtOpen ? "" : siteText, siteText)
    : !site ? suggestSites(recentSites, "", "", 3) : [];

  return { editingSite, siteText, onSiteText, openSiteEditor, commitSite, pickSite, siteChips };
}

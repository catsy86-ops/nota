import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { installOverlayLayerSync } from "@/lib/overlayLayers";
import { resetStudyForTests } from "@/lib/study/data";
import { addJournalEntry, saveSiteCard } from "@/lib/study/store";
import { yjsStore } from "@/lib/yjsStore";
import { SiteCardDialog } from "./SiteCardDialog";

vi.setConfig({ testTimeout: 20_000 });

/**
 * Escape zaraz po otwarciu okna nad oknem (`installOverlayLayerSync`). Bez `act`, bo ono samo opróżnia kolejkę Reacta
 * i chowa błąd: klawisz musi trafić w chwilę, gdy okno już jest, a odłożony render jeszcze nie ruszył.
 */
const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let actBefore: boolean | undefined;
let root: Root;
let host: HTMLElement;
let uninstall: () => void;

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const task = () => new Promise((r) => setTimeout(r, 0));
/** Tylko mikrozadania: zadania przeglądarki (w tym odłożony render Reacta) jeszcze czekają. */
const microtasks = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const escape = () => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
const settle = async () => { for (let i = 0; i < 10; i++) await task(); };

beforeEach(async () => {
  actBefore = env.IS_REACT_ACT_ENVIRONMENT;
  localStorage.clear();
  await yjsStore.resetForTests();
  resetStudyForTests();
  env.IS_REACT_ACT_ENVIRONMENT = false;
  uninstall = installOverlayLayerSync();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  root.unmount();
  await settle();
  uninstall();
  host.remove();
  env.IS_REACT_ACT_ENVIRONMENT = actBefore;
  localStorage.clear();
  await yjsStore.resetForTests();
});

function Card() {
  const [id, setId] = useState<string | null>("esc-1");
  return <MemoryRouter><SiteCardDialog siteId={id} onOpenChange={(o) => { if (!o) setId(null); }} onShowEntries={() => {}} onReport={() => {}} onNewEntry={() => {}} /></MemoryRouter>;
}

it("protokół odbioru: Escape zaraz po otwarciu zamyka protokół, a karta budowy zostaje; drugi zamyka kartę", async () => {
  saveSiteCard("esc-1", { name: "Lipowa 5", address: "", investor: "" });
  addJournalEntry({ kind: "ok", topic: null, text: "Piony", site: "Lipowa 5" });
  root.render(<Card />);
  await waitFor(() => expect(byId("site-card")).not.toBeNull());
  await settle();
  fireEvent.mouseDown([...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.includes("Papiery"))!, { button: 0 });
  await waitFor(() => expect(byId("handover-open")).toBeEnabled());
  await settle();

  byId("handover-open")!.click();
  await microtasks();
  expect(byId("handover-dialog")).not.toBeNull();
  escape();
  await waitFor(() => expect(byId("handover-dialog")).toBeNull());
  await settle();
  expect(byId("site-card")).not.toBeNull();

  escape();
  await waitFor(() => expect(byId("site-card")).toBeNull());
});

function SheetOverDialog() {
  const [below, setBelow] = useState(true);
  const [above, setAbove] = useState(false);
  return (
    <>
      <Dialog open={below} onOpenChange={setBelow}>
        <DialogContent aria-describedby={undefined} data-testid="below"><DialogTitle>Spód</DialogTitle><button data-testid="open" onClick={() => setAbove(true)}>Otwórz</button></DialogContent>
      </Dialog>
      <Sheet open={above} onOpenChange={setAbove}>
        <SheetContent aria-describedby={undefined} data-testid="above"><SheetTitle>Wierzch</SheetTitle></SheetContent>
      </Sheet>
    </>
  );
}

it("dowolne okno: ten sam Escape zamyka arkusz na wierzchu, nie okno pod nim", async () => {
  root.render(<SheetOverDialog />);
  await waitFor(() => expect(byId("below")).not.toBeNull());
  await settle();
  byId("open")!.click();
  await microtasks();
  expect(byId("above")).not.toBeNull();
  escape();
  await settle();
  expect(byId("above")).toBeNull();
  expect(byId("below")).not.toBeNull();
});

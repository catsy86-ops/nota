import { useEffect } from "react";
import type { NavigateFunction } from "react-router-dom";
import { toast } from "sonner";
import type { ComposerAction } from "@/lib/composerTypes";
import { whenNotesReady, type useNotes } from "@/hooks/useNotes";
import { logDiag } from "@/lib/diagnostics";
import { useLatestRef } from "@/hooks/useLatestRef";
import { claimShare, parseShare, SHARE_PATH } from "@/lib/shareTarget";
import { sweepShareInbox, takeShareInbox } from "@/lib/shareInbox";
import { openFileInPlans } from "@/lib/plans/planHandoff";
import { isNativeShell } from "@/lib/native/platform";

type AddNote = ReturnType<typeof useNotes>["addNote"];

interface LaunchIntentsDeps {
  navigate: NavigateFunction;
  /** Dodaje notatkę (z poświatą i kontekstem widoku) i zwraca jej id. */
  addNote: AddNote;
  openNote: (id: string) => void;
  expandComposer: (action?: ComposerAction) => void;
  /** Skrót PWA „Do skrzynki” (`?skrzynka=1`, Skrzynka 2.3). */
  openQuickInbox?: () => void;
}

/**
 * Wejścia z `manifest.webmanifest`, raz przy starcie: skróty z ekranu głównego „Nowa notatka” (`?new=1`),
 * „Nowa lista” (`?new=list`), „Szukaj” (`?szukaj=1`) i Web Share Target (`/share?share-title/-text/-url=`,
 * z plikami — `?inbox=<id>` odłożone przez service worker). Adres czyści się od razu.
 */
export function useLaunchIntents(deps: LaunchIntentsDeps) {
  // Funkcje z ostatniego renderu — efekt biegnie raz, a zapis czeka na wczytanie bazy.
  const latest = useLatestRef(deps);
  useEffect(() => {
    const { navigate, expandComposer } = latest.current;
    const add: AddNote = (...args) => latest.current.addNote(...args);
    const open = (id: string) => latest.current.openNote(id);
    const params = new URLSearchParams(window.location.search);
    const shared = parseShare(window.location.pathname, window.location.search);
    const inbox = params.get("inbox");
    // Porzucone wpisy udostępnień z plikami (Plan-nowy 1.10) — po starcie, bez pośpiechu.
    const sweep = window.setTimeout(() => void sweepShareInbox(), 10_000);
    if (inbox !== null && window.location.pathname === SHARE_PATH) {
      // Udostępnienie z plikami: service worker odłożył je pod `?inbox=<id>` (sw-share.js).
      // `0` = SW nie zdołał zapisać, nie ma czego odbierać.
      navigate("/", { replace: true });
      void whenNotesReady().then(async () => {
        const received = inbox === "0" ? null : await takeShareInbox(inbox);
        if (!received) {
          toast.error("Nie udało się odebrać udostępnionych plików", { description: "Spróbuj udostępnić jeszcze raz." });
          return;
        }
        const { receiveShared } = await import("@/lib/receiveShared");
        await receiveShared(received, { add, open, navigate: (url) => latest.current.navigate(url) });
      });
    } else if (shared) {
      // Adres czyścimy od razu — odświeżenie nie ma co powtarzać; `claimShare`
      // łapie jeszcze przypadek odświeżenia, zanim router zdążył zamienić wpis.
      navigate("/", { replace: true });
      // Adres `/share?…` może otworzyć każda strona (link, zakładka-clipper), więc zapis czeka na „Zapisz”:
      // obca strona nie dopisze po cichu notatki, która rozeszłaby się synchronizacją (Plan-nowy 1.8).
      if (claimShare(shared)) {
        void whenNotesReady().then(() => {
          toast("Zapisać w NOTKACH?", {
            id: "share-confirm",
            duration: 30_000,
            description: shared.title || shared.content.slice(0, 120),
            action: {
              label: "Zapisz",
              onClick: () => {
                const id = add(shared.title, shared.content);
                toast.success("Zapisano w NOTKACH", { action: { label: "Otwórz", onClick: () => open(id) } });
              },
            },
            cancel: { label: "Pomiń", onClick: () => {} },
          });
        });
      }
    } else if (window.location.pathname === SHARE_PATH) {
      // Pusty `/share` (np. ręcznie wpisany adres) — po prostu wróć do Notatek.
      navigate("/", { replace: true });
    } else if (params.get("new")) {
      // Skrót „Nowa lista” (`?new=list`) otwiera kompozytor od razu w trybie listy.
      expandComposer(params.get("new") === "list" ? "list" : undefined);
      window.history.replaceState(null, "", window.location.pathname);
    } else if (params.get("skrzynka")) {
      // Skrót „Do skrzynki”: małe okno z polem Skrzynki nad widokiem startowym.
      window.history.replaceState(null, "", window.location.pathname);
      latest.current.openQuickInbox?.();
    } else if (params.get("szukaj")) {
      // Skrót „Szukaj”: kursor w polu wyszukiwania (widocznym — na telefonie i komputerze to inne pola).
      // Bez gestu iOS nie otworzy klawiatury; Android tak.
      window.history.replaceState(null, "", window.location.pathname);
      window.setTimeout(() => {
        const input = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="search"]')).find((el) => el.offsetParent !== null);
        input?.focus();
      }, 300);
    }
    return () => window.clearTimeout(sweep);
  }, [latest]);

  // APK: PDF albo DXF idzie do „Nowej analizy”, udostępnione zdjęcia i tekst do notatki albo wpisu, skrót na ikonie pod swój adres.
  useEffect(() => {
    if (!isNativeShell()) return;
    let live = true;
    void whenNotesReady().then(() => import("@/lib/native/openFile")).then((m) => {
      if (!live) return;
      const navigate = (url: string) => latest.current.navigate(url);
      return m.startOpenFiles({
        onDrawing: (file) => openFileInPlans(file, navigate),
        onShared: (received) => void import("@/lib/receiveShared").then(({ receiveShared }) => receiveShared(received, {
          add: (...args) => latest.current.addNote(...args), open: (id) => latest.current.openNote(id), navigate,
        })).catch((e) => logDiag("warn", "share", "odbiór udostępnienia", e)),
        // Najpierw Notatki: tam jest pole nowej notatki, a Praca czyta adres tylko przy wejściu, więc musi wejść od nowa.
        onShortcut: (url) => {
          navigate("/");
          window.setTimeout(() => { if (url === null) latest.current.expandComposer(); else navigate(url); }, 50);
        },
      });
    }).catch((e) => logDiag("warn", "plans", "odbiór plików z innych aplikacji", e));
    return () => { live = false; };
  }, [latest]);
}

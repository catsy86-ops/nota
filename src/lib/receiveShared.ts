import type { Attachment } from "@/lib/attachments";
import { toast } from "@/lib/notify";
import { importNoteFiles, warnImportedFiles } from "@/lib/inboxFiles";
import { openFileInPlans } from "@/lib/plans/planHandoff";
import type { SharedInbox } from "@/lib/shareInbox";
import { parseShare, SHARE_PATH } from "@/lib/shareTarget";

interface Deps {
  /** `addNote` z `useNotes`: tytuł, treść, kolor, etykiety, termin, obrazy, lista, powtarzanie, folder, załączniki. */
  add: (title: string, content: string, color: "default", labels: string[], reminder: null, images: string[], checklist: never[], priority: "none", folderId: null, attachments: Attachment[]) => string;
  open: (id: string) => void;
  navigate: (url: string) => void;
}

/**
 * Udostępnione z innej aplikacji (PWA: service worker, APK: `OpenFilePlugin`): pyta, czy zapisać, a potem gdzie — notatka,
 * wpis z budowy albo Plany. Ładowane dopiero przy udostępnieniu.
 */
export async function receiveShared(received: SharedInbox, { add, open, navigate }: Deps): Promise<void> {
  if (received.skipped > 0) toast.warning(received.skipped === 1 ? "Jeden plik pominięty" : `Pominięte pliki: ${received.skipped}`, { description: "Jedno udostępnienie przyjmuje do 30 plików, każdy do 10 MB." });
  // Formularz z obcej strony też może trafić na `/share` (Origin: null przechodzi sprawdzenie w sw-share.js), więc
  // zapis czeka na „Zapisz” jak przy udostępnieniu samego tekstu (S6 audytu).
  const preview = parseShare(SHARE_PATH, received.query);
  const saveIt = await new Promise<boolean>((resolve) => {
    const n = received.files.length;
    toast("Zapisać udostępnione w NOTKACH?", {
      id: "share-inbox-confirm",
      duration: 30_000,
      description: preview?.title || (n > 0 ? (n === 1 ? "1 plik" : `Pliki: ${n}`) : preview?.content.slice(0, 120)),
      action: { label: "Zapisz", onClick: () => resolve(true) },
      cancel: { label: "Pomiń", onClick: () => resolve(false) },
      onDismiss: () => resolve(false),
      onAutoClose: () => resolve(false),
    });
  });
  if (!saveIt) return;
  // „Do Planów” (P3 planu końcowego): jeden PDF (np. eksport z DWG FastView) — nowa analiza albo notatka jak dotąd.
  // Zamknięcie dymku zapisuje notatkę, więc plik nigdy nie przepada.
  const only = received.files.length === 1 ? received.files[0] : null;
  if (only && (only.type === "application/pdf" || /\.pdf$/i.test(only.name))) {
    const toPlans = await new Promise<boolean>((resolve) => {
      toast("Otworzyć PDF jako plan?", {
        id: "share-plan-choice",
        duration: 20_000,
        description: only.name,
        action: { label: "Do Planów", onClick: () => resolve(true) },
        cancel: { label: "Notatka", onClick: () => resolve(false) },
        onDismiss: () => resolve(false),
        onAutoClose: () => resolve(false),
      });
    });
    if (toPlans) {
      openFileInPlans(only, navigate);
      return;
    }
  }
  const imported = await importNoteFiles(received.files);
  const text = preview ?? { title: "", content: "" };
  if (!text.title && !text.content && imported.images.length === 0 && imported.attachments.length === 0) {
    toast.error("Z udostępnienia nie ma czego zapisać");
    return;
  }
  const warn = () => warnImportedFiles(imported);
  const saveAsNote = () => {
    const id = add(text.title, text.content, "default", [], null, imported.images, [], "none", null, imported.attachments);
    warn();
    toast.success("Zapisano w NOTKACH", { action: { label: "Otwórz", onClick: () => open(id) } });
  };
  // H4.1: same zdjęcia, a Praca jest w użyciu — pytamy, czy to wpis z budowy. Zamknięcie dymku albo brak
  // odpowiedzi zapisuje notatkę jak dotąd, więc zdjęcia nigdy nie przepadają.
  const { yStudy } = await import("@/lib/study/data");
  const study = yStudy.get();
  const usesWork = study.journal.length > 0 || Object.keys(study.sites).length > 0;
  if (imported.images.length === 0 || imported.attachments.length > 0 || !usesWork) { saveAsNote(); return; }
  let decided = false;
  const asNote = () => { if (decided) return; decided = true; saveAsNote(); };
  const asEntry = () => {
    if (decided) return;
    decided = true;
    void import("@/lib/study/shareToEntry").then(({ sharedToEntry }) => {
      const extra = sharedToEntry(imported.images, [text.title, text.content].filter(Boolean).join("\n"));
      warn();
      navigate("/praca?wpis=1");
      // U góry: na dole leży „Zapisz wpis” otwartego arkusza.
      if (extra > 0) toast.success(extra === 1 ? "Reszta zdjęć zapisana w kolejnym wpisie" : `Reszta zdjęć zapisana w ${extra} kolejnych wpisach`, { position: "top-center" });
    }, () => asNoteAfterFailure());
  };
  // Moduł wpisu nie doszedł (brak sieci przy pierwszym użyciu) — zdjęcia idą do notatki.
  const asNoteAfterFailure = () => saveAsNote();
  const n = imported.images.length;
  toast(`Zapisać ${n === 1 ? "zdjęcie" : `${n} zdjęć`} jako…`, {
    id: "share-choice",
    duration: 20_000,
    description: study.site ? `Wpis z budowy: ${study.site}` : undefined,
    action: { label: "Wpis z budowy", onClick: asEntry },
    cancel: { label: "Notatka", onClick: asNote },
    onDismiss: asNote,
    onAutoClose: asNote,
  });
}

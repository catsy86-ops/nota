// S1.1: polityka Trusted Types przed jakimkolwiek kodem, który mógłby pisać HTML.
import "@/lib/trustedTypes";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import App from "./App.tsx";
import { applyProtocolLink } from "@/lib/protocolLink";
import { applyStartView } from "@/lib/startView";
import { applyStoreStart } from "@/lib/storeStart";
import "@/lib/inputModality";
import "./styles/fonts-latin/@fontsource-variable-plus-jakarta-sans-index.css";
// Cyfry o stałej szerokości (rachunek w Grafiku); `wght.css` bez kursywy.
import "./styles/fonts-latin/@fontsource-variable-jetbrains-mono-wght.css";
import "./index.css";
// Słownik ruchu (4.1): zaraz po index.css, żeby kolejność kaskady została jak przed wydzieleniem.
import "./styles/motion.css";
// Kroje stylów (Ustawienia → Wygląd). @font-face pobiera plik dopiero, gdy styl go użyje.
import "./styles/fonts-latin/@fontsource-barlow-condensed-600.css";
import "./styles/fonts-latin/@fontsource-variable-unbounded-wght.css";
import "./styles/fonts-latin/@fontsource-variable-fraunces-soft.css";
import "./styles/fonts-latin/@fontsource-variable-bricolage-grotesque-wght.css";
import "./styles/skins.css";
import "./styles/accents.css";
import "./styles/backdrop.css";
import "./styles/shape.css";
// Kroje tekstu do wyboru (Wygląd → „Krój tekstu”) — plik pobiera się dopiero po wyborze.
import "./styles/fonts-latin/@fontsource-variable-inter-wght.css";
import "./styles/fonts-latin/@fontsource-variable-nunito-wght.css";
import "./styles/fonts-latin/@fontsource-variable-atkinson-hyperlegible-next-wght.css";
import "./styles/fonts-latin/@fontsource-variable-literata-wght.css";
import "./styles/fonts-latin/@fontsource-variable-manrope-wght.css";
import "./styles/fonts-latin/@fontsource-variable-lexend-wght.css";
import "./styles/fonts.css";
import "./styles/site.css";
// Rozmiar tekstu wybrany w Ustawieniach (`--text-scale`); przed preferencjami systemu.
import "./styles/text-size.css";
// Preferencje systemu (3.12): ostatni, bo nadpisuje tokeny motywów i rozmycia.
import "./styles/preferences.css";
// Tryb budowa ustawia `html[data-site]` przy imporcie — przed pierwszym malowaniem.
import "./lib/siteMode";
import "./lib/appFont";
import "./lib/textSize";
// Tło, kształt i akcent (plan motywów 1.3, 1.2, 1.1) — atrybuty na <html> przed pierwszym malowaniem.
import "./lib/backdrop";
import "./lib/shape";
import "./lib/oled";
import "./lib/sectionColors";
import "./lib/uiDensity";
import "./lib/accent";
// Ramki i poświaty (Wygląd) nakładane już przy starcie, nie dopiero po otwarciu Ustawień.
import "./lib/frameLook";
import "./lib/glowLook";
// Styl na noc (plan motywów 1.4): przełącza styl o zadanej porze, także zaraz po starcie.
import "./lib/skinSchedule";
import { isNativeShell, isPackagedApp, isStoreBuild } from "@/lib/native/platform";
import { registerServiceWorker, applyServiceWorkerUpdate, SW_UPDATE_EVENT } from "./lib/registerSW";
import { getAutoUpdate } from "./lib/autoUpdate";
import { hasUnsavedWork } from "./lib/saveStatus";
import { setupFileLaunch } from "./lib/fileLaunch";
import { requestPersistentStorage } from "./lib/storagePersistence";
import { installGlobalDiagHandlers } from "./lib/diagnostics";
import { startTabSync } from "./lib/tabSync";
import { docGeneration, watchDocGeneration } from "./lib/docReplaceCore";
import { yjsStore } from "./lib/yjsStore";
import { IDB } from "@/lib/storage/names";
import { hideBootSplash } from "./lib/bootSplash";
import { installKeyboardInset } from "./lib/keyboardInset";
import { installPageHidden } from "./lib/pageHidden";
import { installOverlayLayerSync } from "./lib/overlayLayers";

installGlobalDiagHandlers();
installKeyboardInset();
installPageHidden();
installOverlayLayerSync();
// Pomiar INP/CLS tylko w dev (plan UI/UX 0.4): w produkcji blok znika z paczki.
if (import.meta.env.DEV) void import("./lib/perfProbe").then((m) => m.installPerfProbe());

// Zmiany notatek i Grafiku od razu w innych kartach tej przeglądarki, także bez P2P.
startTabSync(yjsStore.doc, IDB.doc, yjsStore.ready(), yjsStore.isPersistenceOrigin, docGeneration());
// Wymiana całego dokumentu w innej karcie (Z-16.1B): ta karta ma stary stan — przeładowanie.
watchDocGeneration();

// Z-13.4: w APK `navigator.share` z plikami przez wtyczkę (WebView go nie ma); PWA modułu nie pobiera.
if (isNativeShell()) void import("@/lib/native/fileShare").then((m) => m.installNativeFiles());
// APK i aplikacja na komputer nie aktualizują się same: raz dziennie pytanie o nowsze wydanie, po starcie i bez pośpiechu.
// Wersję z Google Play aktualizuje sklep.
if (isPackagedApp() && !isStoreBuild()) window.setTimeout(() => void import("@/lib/native/apkUpdate").then((m) => m.startApkUpdates(), () => undefined), 8_000);

// Q3.7: `/?link=web+notatnik:…` z protokołu w manifeście → adres w aplikacji, zanim router go przeczyta.
applyProtocolLink();
// Nowa instalacja z Google Play zaczyna od Pracy; przed `applyStartView`, bo ustawia dział startowy.
applyStoreStart();
// D-1: „Otwieraj na” — goły `/` na początku sesji przechodzi do wybranego działu, zanim router go przeczyta.
applyStartView();
createRoot(document.getElementById("root")!).render(<App />);
hideBootSplash(yjsStore.ready());

registerServiceWorker();
setupFileLaunch();
void requestPersistentStorage();
// Kopia dzienna w OPFS (Q1.4): moduł dopiero po wczytaniu dokumentu, poza paczką startową.
void yjsStore.ready().then(() => import("./lib/dailySnapshot")).then((m) => m.startDailySnapshots(), () => undefined);
// Audyt OWASP: jawne ślady notatek, które zostały prywatne (historia wersji, tytuły powiadomień).
void yjsStore.ready().then(() => Promise.all([import("./lib/private/traces"), import("./lib/versionsStore")])).then(([m, v]) => { m.startPrivateTraces(yjsStore, v.versionsStore); }, () => undefined);
// D2.2: migracje dokumentu z rejestru (pusty rejestr — sam import, bez blokady i migawki).
void yjsStore.ready().then(() => import("./lib/migrations/start")).then((m) => m.startDocMigrations(), () => undefined);

window.addEventListener(SW_UPDATE_EVENT, (e) => {
  const registration = (e as CustomEvent<ServiceWorkerRegistration>).detail;
  toast("Dostępna nowa wersja aplikacji", {
    id: "sw-update",
    // Auto-aktualizacja (`autoUpdate.ts`) mówi, kiedy wersja wejdzie sama — wtedy przycisk to tylko „teraz”.
    description: getAutoUpdate()
      ? "Zainstaluje się sama, gdy wyjdziesz z aplikacji albo przez minutę nic nie zrobisz. Notatki są bezpieczne."
      : "Twoje notatki są bezpieczne — zapisane dane nie zostaną utracone.",
    duration: Infinity,
    action: {
      label: getAutoUpdate() ? "Odśwież teraz" : "Odśwież",
      // Z niezapisaną pracą przeładowanie zgubiłoby ją: najpierw zapis, potem wersja.
      onClick: () => {
        if (hasUnsavedWork()) {
          toast("Poczekaj, aż zapisze się ostatnia zmiana", { description: "Wtedy wersja podmieni się bez utraty tekstu." });
          return;
        }
        applyServiceWorkerUpdate(registration);
      },
    },
  });
});


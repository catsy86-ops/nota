import type { SettingsTab } from "@/lib/settingsDeepLink";
import { foldName } from "@/lib/study/siteKey";
import { getInvoicing } from "@/lib/study/invoicing";
import { isNativeShell, isPackagedApp } from "@/lib/native/platform";
import { pushPrefs } from "@/lib/push/prefs";

/**
 * Sekcje Ustawień do palety poleceń (nowy plan 5.3). `title` to dokładny tytuł sekcji
 * (`<Section title=…>` / `<SettingsGroup title=…>`): po otwarciu okno przewija do nagłówka
 * o tym tekście (albo przełącznika o tej nazwie). `words` — inne słowa, którymi ludzie tego szukają. Test
 * `settingsIndex.test.ts` pilnuje, żeby każdy tytuł nadal był w kodzie Ustawień.
 */
interface SettingsEntry {
  title: string;
  tab: SettingsTab;
  words?: string;
  /** Sekcja w zwiniętym bloku: `aria-controls` przycisku, który trzeba najpierw rozwinąć. */
  expand?: string;
  /** Tytuł zmienia się z ustawieniem („Autozapis co 5 s”): nagłówek ma się tylko od niego zaczynać. */
  prefix?: boolean;
  /** Inne tytuły tej samej sekcji (w APK, przed dołączeniem do grupy). */
  also?: readonly string[];
  /** Id elementu, gdy miejsce nie ma nagłówka ani przełącznika o tym tytule. */
  at?: string;
  /** Sekcja jest poza APK (`web`), tylko w przeglądarce (`browser`, bez aplikacji na komputer), w APK, przy powiadomieniach działających po zamknięciu (`push`), z zapisem do plików, z klawiaturą albo przy włączonym „Wystawiam faktury”. */
  only?: "web" | "browser" | "native" | "push" | "files" | "keyboard" | "invoices";
}

const ADV = "wyglad-zaawansowane-tresc";
const NOTE_VIEW = "wyglad-widok-tresc";
const BACKUP_ADV = "kopia-zaawansowane-tresc";

export const SETTINGS_INDEX: readonly SettingsEntry[] = [
  { title: "Aktualizacje", tab: "general", words: "aktualizacja sprawdź odśwież nowa wersja automatycznie update" },
  { title: "Galeria stylów", tab: "appearance", words: "motyw skórka wygląd zeszyt neon hydraulika" },
  { title: "Jasność", tab: "appearance", words: "ciemny jasny tryb nocny motyw" },
  { title: "Akcent", tab: "appearance", words: "kolor barwa" },
  { title: "Rozmiar tekstu", tab: "appearance", words: "czcionka większy mniejszy powiększ" },
  { title: "Tryb budowa: większy tekst i przyciski", tab: "appearance", words: "rękawice duże przyciski" },
  { title: "Krój tekstu", tab: "appearance", expand: ADV, words: "czcionka font inter literata atkinson" },
  { title: "Kształt", tab: "appearance", expand: ADV, words: "zaokrąglenie rogi" },
  { title: "Ramki", tab: "appearance", expand: ADV },
  { title: "Poświata", tab: "appearance", expand: ADV },
  { title: "Tło", tab: "appearance", expand: ADV, words: "kratka ciche gładkie" },
  { title: "Kolory działów", tab: "appearance", expand: ADV },
  { title: "Styl na noc", tab: "appearance", expand: ADV, words: "wieczór automatycznie" },
  { title: "Styl pory roku", tab: "appearance", expand: ADV, words: "sezon zima lato" },
  { title: "Kod wyglądu", tab: "appearance", expand: ADV, words: "udostępnij wygląd import" },
  { title: "Czarne tło w ciemnym (OLED)", tab: "appearance", expand: ADV, words: "ciemny bateria" },
  { title: "Otwieraj na", tab: "appearance", words: "start pierwszy ekran ostatni dział" },
  { title: "Gęstość", tab: "appearance", expand: NOTE_VIEW, words: "zwarte kafle odstępy" },
  { title: "Liczba kolumn", tab: "appearance", expand: NOTE_VIEW, prefix: true, words: "kafle siatka szerokość" },
  { title: "Działy na pasku", tab: "appearance", expand: "wyglad-dzialy-tresc", words: "ukryj widoki nawigacja menu" },
  { title: "Dolny pasek", tab: "appearance", words: "telefon nawigacja" },
  { title: "Karty na Dziś", tab: "appearance", expand: "wyglad-dzis-tresc", words: "dziś pulpit" },
  { title: "Gęstość interfejsu (komputer)", tab: "appearance", expand: ADV, words: "zwarty odstępy" },
  { title: "Domyślny układ siatki", tab: "appearance", expand: NOTE_VIEW, words: "kafle lista kolumny" },
  { title: "Domyślne sortowanie i grupowanie", tab: "appearance", expand: NOTE_VIEW, words: "kolejność notatek" },
  { title: "Ruch i animacje", tab: "appearance", words: "ograniczony ruch animacja" },
  { title: "Efekty i zabawa", tab: "appearance", expand: "wyglad-efekty-tresc", words: "wibracje konfetti dźwięk" },
  { title: "Branże", tab: "work", words: "praca hydraulik elektryk zawód fach domyślna budowa" },
  { title: "Praca i Grafik", tab: "work", words: "zmiany hydraulik" },
  { title: "Status powiadomień w przeglądarce", tab: "notifications", only: "web", words: "powiadomienia zgoda przypomnienia" },
  { title: "Powiadomienia przy zamkniętej aplikacji", tab: "notifications", words: "push powiadomienia alarm budzik" },
  { title: "Alarmy telefonu", tab: "notifications", only: "native", words: "alarm budzik pilne dzwonek dźwięk powiadomienia przypomnienia" },
  { title: "Godziny ciszy", tab: "notifications", words: "cisza noc nie przeszkadzaj wycisz weekend alarm budzik" },
  { title: "Poranne podsumowanie", tab: "notifications", only: "push", words: "rano poranek powiadomienie alarm" },
  { title: "Przegląd tygodnia", tab: "notifications", words: "niedziela podsumowanie" },
  { title: "Dane firmy", tab: "work", words: "nazwa logo znak nip adres telefon konto bankowe protokół wycena faktura pdf należność przypomnienie" },
  { title: "Cennik robocizny (zlecenia własne)", tab: "work", words: "fuchy ceny stawka robocizna usługa wycena praca" },
  { title: "Domyślne warunki wyceny", tab: "work", words: "termin zaliczka gwarancja oferta praca" },
  { title: "Wystawiam faktury", tab: "work", words: "firma działalność ksef księgowa faktura ukryj" },
  { title: "Faktury (KSeF): seria numeracji", tab: "work", only: "invoices", words: "numer faktury ksef drugi telefon praca" },
  { title: "Faktury (KSeF): zaszyfrowany plik", tab: "work", only: "invoices", words: "eksport faktur ksef hasło praca" },
  { title: "Praca pod robotę", tab: "work", expand: "praca-robota-tresc", words: "pogoda jedna ręka jesteś przy budowie położenie lokalizacja dolny pasek" },
  { title: "Sprawdź odcisk protokołu", tab: "work", expand: "praca-odcisk-tresc", words: "protokół podpis sha oryginał praca" },
  { title: "Twoje imię w Pracy", tab: "work", words: "podpis nazwisko" },
  { title: "Domyślny kolor nowej notatki", tab: "general" },
  { title: "Autozapis", tab: "general", prefix: true, words: "autosave zapis automatyczny" },
  { title: "Sprawdzanie pisowni", tab: "general", words: "błędy ortografia słownik" },
  { title: "Wstawiaj datę i godzinę na początku nowej notatki", tab: "general", words: "data godzina stempel" },
  { title: "Pytaj przed przeniesieniem do kosza", tab: "general", words: "kosz usuwanie potwierdzenie" },
  { title: "Pytaj przed archiwizacją", tab: "general", words: "archiwum potwierdzenie" },
  { title: "Skróty klawiszowe", tab: "general", at: "ogolne-skroty", only: "keyboard", words: "klawiatura skrót ctrl" },
  { title: "Przypomnienie „Dziś”", tab: "notifications", prefix: true, words: "powiadomienia codziennie rano" },
  { title: "Przypomnienie „Ten tydzień”", tab: "notifications", prefix: true, words: "powiadomienia tydzień plan" },
  { title: "Prywatne notatki", tab: "general", words: "skarbiec hasło blokada sejf" },
  { title: "Zakładka do zapisu stron", tab: "general", only: "browser", words: "clipper przeglądarka strony" },
  { title: "Dyktowanie głosem", tab: "general", words: "mikrofon mowa" },
  { title: "Funkcje w przygotowaniu", tab: "general", expand: "ogolne-proby-tresc", words: "eksperymenty flagi funkcje próbne poziomica spadek nfc streszczenie" },
  { title: "Trwałość danych w tej przeglądarce", tab: "backup", also: ["Dane na tym telefonie"], words: "pamięć miejsce" },
  { title: "Kopia zapasowa", tab: "backup", words: "backup pobierz wyślij eksport zaszyfruj hasło" },
  { title: "Kopia w folderze telefonu", tab: "backup", only: "native", words: "backup automatyczna dokumenty odinstalowanie nowy telefon" },
  { title: "Szyfrowanie kopii", tab: "backup", words: "backup hasło zaszyfruj automatyczna kod awaryjny" },
  { title: "Kopia zdjęć i plików", tab: "backup", words: "backup zdjęcia załączniki części zip nowy telefon przenieś" },
  { title: "Kopie dzienne na tym urządzeniu", tab: "backup", words: "backup migawka wczoraj odzyskaj" },
  { title: "Kopia automatyczna", tab: "backup", expand: BACKUP_ADV, prefix: true, words: "backup sama co ile dni przypomnienie" },
  { title: "Co jest w kopii", tab: "backup", expand: BACKUP_ADV, words: "obrazy planów podpisy klientów" },
  { title: "Miejsce zapisu kopii", tab: "backup", expand: BACKUP_ADV, only: "files", words: "backup kopia zapasowa folder plik" },
  { title: "Nieużywane pliki", tab: "backup", expand: BACKUP_ADV, words: "sprzątanie miejsce" },
  { title: "Zdarzenia bezpieczeństwa", tab: "backup", expand: BACKUP_ADV, words: "dziennik log" },
  { title: "Miejsce na zdjęcia budów", tab: "backup", expand: BACKUP_ADV, words: "pamięć zdjęcia" },
  { title: "Przywracanie z kopii", tab: "backup", words: "backup import odtwórz" },
  { title: "O aplikacji", tab: "backup", words: "wersja aktualizacja build offline" },
  { title: "Diagnostyka", tab: "backup", expand: BACKUP_ADV, words: "błędy raport" },
  { title: "Dodaj urządzenie", tab: "sync", also: ["Mam już grupę"], words: "parowanie paruj połącz qr kod skaner telefon komputer synchronizacja grupa" },
  { title: "Urządzenia w grupie", tab: "sync", also: ["Zacznij nową grupę"], words: "synchronizacja nowa kod telefon komputer" },
  { title: "Synchronizacja przez plik", tab: "sync", words: "sync plik urządzenia" },
];

function isAvailable({ only }: SettingsEntry): boolean {
  if (!only) return true;
  if (only === "invoices") return getInvoicing();
  if (only === "web") return !isNativeShell();
  if (only === "browser") return !isPackagedApp();
  if (only === "native") return isNativeShell();
  // Planuje je telefon (APK) albo własny serwer — bez nich `PushSettings` nie pokazuje przełącznika.
  if (only === "push") return isNativeShell() || pushPrefs.get().enabled;
  if (only === "files") return "showSaveFilePicker" in window;
  return !window.matchMedia?.("(pointer: coarse)").matches;
}

const tokens = (s: string) => foldName(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const folded = SETTINGS_INDEX.map((e) => ({ e, title: tokens(e.title), all: tokens(`${e.title} ${e.words ?? ""}`) }));
const GENERIC = "ustawienia";

/**
 * Sekcje pasujące do zapytania (bez polskich znaków i wielkości liter); każde słowo musi zaczynać któreś słowo sekcji.
 * Trafienie w środku słowa („sta” w „ustawienia”) dawało pół spisu i chowało właściwą pozycję za limitem. Najpierw
 * trafienia w tytule. Samo „ustawienia” niczego nie zawęża, więc jest pomijane.
 */
export function searchSettings(query: string, limit = 5): SettingsEntry[] {
  const words = tokens(query).filter((w) => w.length > 1 && !(w.length > 3 && GENERIC.startsWith(w)));
  if (words.length === 0) return [];
  const match = (list: string[]) => words.every((w) => list.some((t) => t.startsWith(w)));
  const hits = folded.filter(({ e, all }) => match(all) && isAvailable(e));
  return [...hits.filter((h) => match(h.title)), ...hits.filter((h) => !match(h.title))].slice(0, limit).map(({ e }) => e);
}

/** Miejsce sekcji w narysowanej karcie Ustawień: nagłówek, przełącznik o tej nazwie albo element o podanym id. */
export function findSettingsTarget(root: HTMLElement, title: string): HTMLElement | null {
  const e = SETTINGS_INDEX.find((x) => x.title === title);
  const names = [title, ...(e?.also ?? [])];
  const text = (h: HTMLElement) => h.textContent?.trim() ?? "";
  return [...root.querySelectorAll<HTMLElement>("h2, h3, h4")].find((h) => names.some((n) => text(h) === n || (e?.prefix && text(h).startsWith(n))))
    ?? [...root.querySelectorAll<HTMLElement>('[role="switch"]')].find((x) => document.getElementById(x.getAttribute("aria-labelledby") ?? "")?.textContent?.trim() === title)
    ?? (e?.at ? root.querySelector<HTMLElement>(`#${e.at}`) : null);
}

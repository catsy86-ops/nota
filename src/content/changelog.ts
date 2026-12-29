/**
 * „Co nowego” (U-4, plan Ustawień 4.2). Ręcznie pisane zdania dla użytkownika, nie commity.
 * Nowe wydanie: dopisz wpis na górze, podbij `APP_VERSION` i zapisz wzorzec kopii wydania
 * (`GEN_RELEASE_FIXTURE=1 npx vitest run src/test/fixtures/backups/releases`, DA-1). Dymek pokazuje najwyżej 5 punktów.
 */
export const APP_VERSION = "2026.12.29";

interface ChangelogEntry {
  version: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "2026.12.29",
    items: [
      "Protokoły, raport, wycena i lista materiału po niemiecku albo angielsku; budowa pamięta język.",
      "„Ten tydzień”: zmiany, terminy, zlecenia, dostawy i godziny na budowach na jednym ekranie.",
      "Kopia wszystkich zdjęć i plików w częściach, do przeniesienia na nowy telefon.",
      "Android: aparat, drukowanie do PDF, „Udostępnij” do NOTKI i skróty po przytrzymaniu ikony.",
      "„Zakończ dzień” zapisuje godziny jednym przyciskiem, a szukanie pokazuje najpierw najlepsze trafienia.",
    ],
  },
  {
    version: "2026.12.28",
    items: [
      "Praca dla elektryka: własne etapy i punkty, protokół pomiarów, rozdzielnica i trasy przewodów na planach.",
      "Plany z PDF i DXF: pomiar, pinezki usterek, porównanie dwóch wersji i zestawienie materiału.",
      "Faktura prosto z rozliczenia budowy, wpłaty, stawka „zw” i lista „Do wgrania do KSeF” na Dziś.",
      "Praca bez zasięgu: widać, czy PDF-y i Plany są już w telefonie, a brakujące pobierają się na Budowie.",
      "Notatki: własny szablon notatki dnia, scalanie podobnych, szukanie w nazwach plików i cofanie w edytorze.",
    ],
  },
  {
    version: "2026.12.10",
    items: [
      "Ustawienia: „Otwieraj na” — start w Notatkach, Dziś, Pracy albo w ostatnim dziale.",
      "Praca: „+” bierze budowę z ekranu Budowa, przytrzymanie „+” to wpis głosem, a „Jak ostatnio” podpowiada materiał z ostatniego wpisu.",
      "Praca: PDF-y działają bez sieci, błąd zdjęcia mówi, co poszło nie tak, i ma „Ponów”.",
      "Kopia: pliki do 100 MB z najnowszymi zdjęciami najpierw i opcja kopii bez podpisów klientów.",
      "Notatki: osadzenie ![[…]] widać w edytorze z podglądem, aliasy przechodzą przez eksport i import ZIP, a wyszukiwanie jest szybsze przy tysiącach notatek.",
    ],
  },
  {
    version: "2026.12.06",
    items: [
      "Praca: przykładowa budowa do obejrzenia; zdjęcie zapisuje się od razu, a seria zdjęć z kilku minut to jeden wpis.",
      "Praca: protokół próby szczelności i dziennik budowy w PDF, roboty dodatkowe z akceptacją klienta.",
      "Powiadomienia: godziny ciszy, poranne podsumowanie, „Odłóż” z zapamiętanym czasem i historia w Ustawieniach.",
      "Notatki prywatne: zaszyfrowane pliki — dodawanie, podgląd i pobieranie.",
      "Wygląd: pięć nowych stylów (Warstwice, Akwarela, Wiśnia, Głębia, Witraż) i jasność „Wg pory”.",
    ],
  },
  {
    version: "2026.10.26",
    items: [
      "Terminy: lista albo kafle, wybór zapamiętany na tym urządzeniu.",
      "Odkładanie: „Za 10 minut”, „Wieczorem”, „Odłóż do…” z datą i „Odłóż wszystkie o godzinę” w jednym dymku.",
      "Terminy serii: „Zakończ serię” w menu terminu; godzina serii wraca po zmianie czasu.",
      "Skrzynka: „Jutro” i „Za tydzień” odkładają notatkę do porządkowania później.",
      "Ustawienia → Wygląd: ukrywanie działów z paska i karty Dziś, które możesz wyłączyć.",
    ],
  },
];

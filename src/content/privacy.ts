/**
 * Prywatność całej aplikacji (krok 4.9). Ta sama treść jest w `public/privacypolicy.html` (adres dla sklepu i okna zgód
 * Androida, które nie uruchamia skryptów); zgodność pilnuje `privacy.test.ts`. Zmiana połączeń albo zgód = zmiana tutaj.
 */
export const PRIVACY: readonly { title: string; items: string[] }[] = [
  {
    title: "Gdzie są Twoje dane",
    items: [
      "Notatki, budowy, zdjęcia, faktury i ustawienia są zapisane tylko na Twoim urządzeniu. Aplikacja nie ma kont.",
      "Nie ma reklam, analityki ani śledzenia. Autor aplikacji nie widzi Twoich danych.",
      "Dane usuniesz, kasując je w aplikacji i opróżniając Kosz albo usuwając aplikację lub dane strony w przeglądarce. Pliki kopii usuwasz osobno.",
    ],
  },
  {
    title: "Kiedy coś wychodzi z urządzenia",
    items: [
      "Pobieranie aplikacji: serwer, z którego się wczytuje, widzi adres internetowy urządzenia, jak przy każdej stronie.",
      "Synchronizacja, gdy ją włączysz: treść jest szyfrowana Twoim kodem parowania. Serwery pomocnicze widzą adres internetowy urządzeń, ale nie treść.",
      "Powiadomienia przez serwer, gdy je włączysz: serwer, którego adres wpiszesz, dostaje godziny przypomnień i przekazuje je przez usługę powiadomień przeglądarki. Tytuły są szyfrowane, jeśli serwer to obsługuje.",
      "Dyktowanie: głos rozpoznaje usługa przeglądarki albo telefonu, na przykład Google lub Apple. Po pobraniu języka na urządzenie głos z niego nie wychodzi.",
      "Pogoda w dzienniku budowy, gdy ją włączysz: Open-Meteo dostaje przybliżone położenie budowy i dzień. Wersja z Google Play tej funkcji nie ma.",
      "Szukanie po znaczeniu, gdy pobierzesz model: plik modelu pobiera się z Hugging Face. Notatki nie są tam wysyłane.",
      "Aplikacja na Androida zainstalowana z pliku raz dziennie pyta GitHuba o numer najnowszej wersji. GitHub widzi adres internetowy telefonu. Wyłączysz to w Ustawieniach, w części „Aktualizacje”.",
      "Mapy, WhatsApp, udostępnianie i pliki: dane trafiają tam, gdzie je wyślesz.",
    ],
  },
  {
    title: "O co aplikacja pyta",
    items: [
      "Aparat: zdjęcia i skanowanie kodów.",
      "Mikrofon: dyktowanie i nagrania głosowe.",
      "Położenie: przypisanie wpisu i budowy do miejsca. Zostaje w aplikacji.",
      "Powiadomienia: przypomnienia o terminach.",
      "Każdej zgody możesz odmówić albo cofnąć ją w ustawieniach telefonu lub przeglądarki. Reszta aplikacji działa dalej.",
    ],
  },
  {
    title: "Kroki i tętno z Health Connect",
    items: [
      "Tylko w aplikacji na Androida zainstalowanej z pliku i tylko po Twojej zgodzie. Wersja z Google Play tej funkcji nie ma. Aplikacja odczytuje kroki i tętno, a niczego nie zapisuje w Health Connect.",
      "Służą do pokazania w zakładce Trening liczby kroków dziś, średniej z 7 dni i średniego tętna.",
      "Zostają w tej aplikacji na tym telefonie, do 30 dni. Nie trafiają do kopii zapasowej, synchronizacji ani żadnej usługi.",
      "Odczyt jest tylko wtedy, gdy otwierasz kartę albo stukasz „Odśwież”, nie w tle.",
      "Usuniesz je w Ćwiczenia → Trening → „Zapomnij dane”. Dostęp cofniesz w „Zgody w Health Connect” albo w ustawieniach systemu.",
    ],
  },
  {
    title: "Zgłoszenie problemu",
    items: [
      "Raport powstaje na urządzeniu i nic nie wysyła się samo. Widzisz całą treść i wybierasz, komu go wysłać.",
      "Raport zawiera wersję aplikacji, rodzaj przeglądarki, stan pamięci i synchronizacji oraz ostatnie błędy. Nie ma w nim treści notatek ani kodu parowania.",
    ],
  },
  {
    title: "Kontakt",
    items: [
      "Autor aplikacji: Grzegorz K. Pytania o prywatność: gkaras86s@gmail.com.",
    ],
  },
];

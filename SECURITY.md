# Bezpieczeństwo

## Zgłaszanie błędu

Znalazłeś lukę? Nie otwieraj publicznego zgłoszenia. Napisz do właściciela repozytorium prywatnie (GitHub → *Security* → *Report a vulnerability*, a gdy ta opcja jest wyłączona — wiadomość na adres z profilu właściciela). Podaj: co zrobiłeś, czego oczekiwałeś, co się stało, wersję (skrót commita albo data) i przeglądarkę. Odpowiedź w ciągu 7 dni; poprawka lub decyzja w ciągu 30.

## Co jest w zakresie

- aplikacja webowa i PWA (`src/`, `public/`, nagłówki z `vercel.json` i `netlify.toml`);
- przekaźnik (`relay-server/`) i serwer powiadomień (`push-server/`);
- własny serwer sygnalizacyjny (`signaling-server/`): nasz obraz Dockera i konfiguracja. Sam program to `y-webrtc-signaling` z pakietu `y-webrtc` — błąd w nim zgłoś też autorom pakietu;
- aplikacja na Androida (`android/`): manifest i uprawnienia, wtyczki, dane trzymane na telefonie, przyjmowanie plików z innych aplikacji;
- skrypty KSeF (`ksef-server/`): dziś tylko ręczna próba połączenia, bez działającego serwera. Tokenu KSeF nie wklejaj do zgłoszenia;
- szyfrowanie skarbca i synchronizacji, import i eksport kopii.

Poza zakresem: złośliwe oprogramowanie na urządzeniu użytkownika, przymus wobec użytkownika, błędy samej przeglądarki i WebCrypto, ataki kanałem bocznym na sprzęt, publiczne serwery sygnalizacyjne WebRTC innych operatorów. Pełny model zagrożeń: [`docs/model-zagrozen.md`](docs/model-zagrozen.md).

## Punkty kontrolne serwerów (`/health`)

Adresy kontrolne są publiczne i nie wymagają logowania, więc nie mogą zdradzać danych. Przekaźnik i serwer powiadomień zwracają pod `/health` tylko `{ "ok": true }`. Serwer sygnalizacyjny nie ma osobnego `/health`: na każde zwykłe zapytanie HTTP odpowiada `200 okay`, co wystarcza monitorowi. Odpowiedź z liczbą albo nazwą pokoi, kodem, adresem urządzenia albo treścią to błąd bezpieczeństwa.

## Obsługiwane wersje

Tylko bieżący `master`. Poprawki nie są przenoszone na starsze wydania.

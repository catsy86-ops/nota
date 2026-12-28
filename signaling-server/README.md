# Serwer sygnalizacyjny (self-hosted)

Notatnik synchronizuje notatki i obrazy między urządzeniami peer-to-peer
przez WebRTC (`y-webrtc`, patrz `src/lib/yjsSync.ts` i `src/lib/imageSync.ts`).
Do nawiązania połączenia P2P potrzebny jest serwer sygnalizacyjny, który tylko
wymienia dane połączenia (offer/answer/ICE). **Treść notatek nigdy przez ten
serwer nie przechodzi** — jest na nią ślepy.

Domyślnie aplikacja używa publicznych serwerów z pakietu `y-webrtc`. Ten folder
to gotowy, samodzielny serwer (`server.js`, protokół zgodny z `y-webrtc`), który można postawić na własnym VPS i wskazać
w aplikacji zamiast albo obok publicznych.

## Wskazanie serwera w aplikacji

Ustawienia → Sync → **Własne serwery sygnalizacyjne**: po jednym adresie w linii,
w formacie `wss://…` (zalecane) albo `ws://…`. Adresy można oddzielić też spacją lub
przecinkiem. Wpis, który nie jest adresem `ws://`/`wss://`, nie zostaje zapisany —
aplikacja wymienia go pod polem. Pusta lista przywraca domyślne serwery.

Adresy są zapisane na urządzeniu (nie w dokumencie Yjs). Tekst notatek i obrazy
używają tej samej listy (`providerOptions` w `yjsSync.ts`), więc nie rozjeżdżają się
na różne serwery. Stan połączeń (ile serwerów odpowiada) widać w Sync i w diagnostyce.

## Uruchomienie lokalnie

```bash
cd signaling-server
npm install
npm start          # nasłuchuje na porcie 4444 (zmień przez PORT=xxxx npm start)
```

## Uruchomienie przez Docker

```bash
cd signaling-server
docker build -t kaczy-signaling .
docker run -d -p 127.0.0.1:4444:4444 --restart unless-stopped kaczy-signaling
```

## Limity

Stałe: wiadomość do 64 KB, 100 tematów (pokoi) na połączenie, 600 wiadomości na minutę na połączenie. Pozostałe ustawia
się zmiennymi środowiska:

| Zmienna | Domyślnie | Znaczenie |
| --- | --- | --- |
| `PORT` | `4444` | Port nasłuchu; `0` wybiera wolny port. |
| `MAX_CONNECTIONS` | `1000` | Połączenia łącznie. |
| `MAX_PER_IP` | `100` | Połączenia z jednego adresu IPv4 albo z jednego prefiksu IPv6 /64. |
| `MAX_NEW_PER_IP` | `300` | Nowe połączenia z tego samego adresu na minutę. |
| `MAX_BYTES_PER_IP` | `67108864` (64 MiB) | Ruch wywołany przez wszystkie połączenia z jednego adresu na minutę. |
| `MAX_PER_TOPIC` | `20` | Połączenia w jednym pokoju. Każda otwarta karta aplikacji to osobne połączenie. |
| `MAX_BYTES_PER_MIN` | `16777216` (16 MiB) | Ruch wywołany przez jedno połączenie na minutę: bajty odebrane i rozesłane (wiadomość razy liczba odbiorców). |
| `SUBSCRIBE_MS` | `10000` | Czas na pierwszą subskrypcję, w milisekundach. |
| `PING_MS` | `30000` | Co ile serwer sprawdza żywe połączenia i miejsca w pełnych pokojach, w milisekundach. |
| `TRUST_PROXY` | wyłączone | `1` bierze adres klienta z ostatniego wpisu `X-Forwarded-For`. |

Wartość liczbowa, która nie jest liczbą całkowitą w dozwolonym zakresie, zatrzymuje start z nazwą zmiennej w dzienniku.
Pusta wartość oznacza domyślną.

Co się dzieje po przekroczeniu:

- Zła wiadomość albo przekroczony limit wiadomości lub bajtów zamyka tylko to jedno połączenie.
- Pełny pokój jest pomijany, a połączenie zostaje w pozostałych pokojach. Jeśli nie weszło do żadnego, zamyka się po
  `SUBSCRIBE_MS`, a aplikacja próbuje ponownie. Gdy w pominiętym pokoju zwolni się miejsce, serwer zamyka czekające
  połączenie, a aplikacja łączy się od nowa i do niego wchodzi.
- Publikacja do pokoju, którego połączenie nie subskrybuje, jest pomijana bez błędu.

Limity wiadomości i bajtów liczą się na połączenie, więc nowe połączenie zaczyna od zera. Dlatego adres
ma własne limity: otwartych połączeń, nowych połączeń i ruchu. Po ich przekroczeniu serwer odpowiada HTTP 429, zanim
połączenie powstanie, a aplikacja ponawia próby coraz rzadziej.

Za własnym reverse proxy ustaw `TRUST_PROXY=1`, inaczej wszyscy dzielą limit adresu pośrednika. Serwer ostrzega o tym raz
w dzienniku, gdy zobaczy nagłówek `X-Forwarded-For` przy wyłączonym zaufaniu. Bez pośrednika zostaw `TRUST_PROXY`
wyłączone, bo klient mógłby podać dowolny adres.

Dziennik zawiera tylko start, błędy konfiguracji i to ostrzeżenie: bez treści, nazw pokoi, nagłówków i adresów IP.

## Wdrożenie

Na dowolnym VPS z Dockerem: skopiuj ten folder, zbuduj obraz i wystaw port za
reverse proxy z TLS (np. Caddy albo nginx z certyfikatem). Przeglądarki poza
`localhost` wymagają `wss://` (nie `ws://`), więc samo otwarte gniazdo nie wystarczy.
Potem wpisz adres `wss://…` w Ustawienia → Sync na każdym urządzeniu, które ma się
synchronizować.

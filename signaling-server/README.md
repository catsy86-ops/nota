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

Wiadomość do 64 KB, 100 tematów na połączenie, 100 połączeń na temat, 600 wiadomości na minutę na połączenie
1000 połączeń łącznie (`MAX_CONNECTIONS`) i 100 z jednego adresu (`MAX_PER_IP`). Połączenie bez subskrypcji zamyka się
po 10 sekundach. Zła wiadomość zamyka tylko to jedno połączenie.

Za własnym reverse proxy ustaw `TRUST_PROXY=1`, inaczej wszyscy dzielą limit adresu pośrednika. Bez pośrednika zostaw
`TRUST_PROXY` wyłączone, bo klient mógłby podać dowolny adres.

## Wdrożenie

Na dowolnym VPS z Dockerem: skopiuj ten folder, zbuduj obraz i wystaw port za
reverse proxy z TLS (np. Caddy albo nginx z certyfikatem). Przeglądarki poza
`localhost` wymagają `wss://` (nie `ws://`), więc samo otwarte gniazdo nie wystarczy.
Potem wpisz adres `wss://…` w Ustawienia → Sync na każdym urządzeniu, które ma się
synchronizować.

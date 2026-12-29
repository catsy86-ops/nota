<div align="center">

# NOTKI

**Notatki, grafik zmian i prowadzenie budowy w jednej aplikacji. Po polsku, bez konta i bez internetu.**

[![CI](https://github.com/catsy86-ops/nota/actions/workflows/ci.yml/badge.svg)](https://github.com/catsy86-ops/nota/actions/workflows/ci.yml)
[![Licencja MIT](https://img.shields.io/badge/licencja-MIT-blue.svg)](./LICENSE)

### [Otwórz aplikację →](https://notkii.vercel.app)

<img src="docs/zrzuty/praca-komputer.png" alt="Ekran budowy na komputerze: etap, zdjęcie, godziny, braki i plan na dziś" width="820">

<img src="docs/zrzuty/praca-telefon.png" alt="Ekran budowy na telefonie" width="260">
&nbsp;&nbsp;
<img src="docs/zrzuty/grafik-telefon.png" alt="Grafik zmian na telefonie: miesiąc ze zmianami dziennymi, nocnymi i urlopem" width="260">

</div>

## Co potrafi

| Dział | Najważniejsze |
|---|---|
| **Notatki** | Markdown z podglądem na żywo, listy zadań, linki `[[między notatkami]]`, szukanie bez polskich znaków, wersje i kosz |
| **Dziś i Terminy** | Plan dnia, przypomnienia jednorazowe i cykliczne, „odłóż”, kalendarz z eksportem do `.ics` |
| **Grafik** | Cykle zmian, norma, nadgodziny, dodatek nocny i święta według Kodeksu pracy, szacunek wypłaty |
| **Praca** | Dziennik budowy ze zdjęciami i dyktowaniem, etapy, punkty, braki, usterki, wyceny, faktury KSeF i protokoły PDF. Dla hydraulika i elektryka |
| **Osobiste** | Ćwiczenia, dieta i masa ciała, długi i pożyczki |
| **Skarbiec** | Notatki prywatne szyfrowane hasłem, z odblokowaniem odciskiem palca lub twarzą |

## Dane i prywatność

- Wszystko zapisuje się **na Twoim urządzeniu**. Nie ma konta, reklam ani śledzenia.
- Synchronizacja telefonu z komputerem jest domyślnie wyłączona. Po włączeniu treść jest szyfrowana od końca do końca.
- Kopię zapasową zapiszesz do pliku, także zaszyfrowaną hasłem. **Rób ją regularnie:** wyczyszczenie danych przeglądarki usuwa też notatki.
- Dyktowanie w przeglądarce może wysyłać nagranie do jej dostawcy (w Chrome do Google), dlatego aplikacja najpierw pyta o zgodę.

Jak zgłosić lukę: [SECURITY.md](./SECURITY.md). Model zagrożeń: [docs/model-zagrozen.md](./docs/model-zagrozen.md).

## Instalacja na telefonie

Otwórz [notkii.vercel.app](https://notkii.vercel.app), a potem:

- **Android (Chrome):** menu ⋮ → „Zainstaluj aplikację”.
- **iPhone (Safari):** „Udostępnij” → „Do ekranu początkowego”.

## Uruchomienie z kodu

Potrzebujesz Node.js 22.12 lub nowszego i npm.

```sh
git clone https://github.com/catsy86-ops/nota.git
cd nota
npm ci
npm run dev
```

| Polecenie | Co robi |
|---|---|
| `npm run build` | Buduje wersję produkcyjną do `dist/` |
| `npm run preview` | Pokazuje zbudowaną wersję |
| `npm test` | Testy jednostkowe (Vitest) |
| `npm run test:e2e` | Testy w przeglądarce (Playwright); za pierwszym razem uruchom `npx playwright install chromium webkit` oraz `npm ci` w `relay-server/` |
| `npm run build:desktop` | Buduje instalator na Windows do `dist-desktop/`; za pierwszym razem uruchom `npm --prefix desktop ci` |
| `npm run typecheck` i `npm run lint` | Sprawdzają typy i styl kodu |

## Jak jest zbudowana

React, TypeScript, Vite i Tailwind. Dane trzyma dokument [Yjs](https://yjs.dev) w IndexedDB, więc zmiany z dwóch urządzeń scalają się bez konfliktów. Aplikacja na Androida korzysta z Capacitora, a aplikacja na komputer z Electrona.

| Katalog | Zawartość |
|---|---|
| `src/` | Aplikacja: `components/` (ekrany), `lib/` (logika i dane), `hooks/` |
| `e2e/` | Testy w przeglądarce i wzorce zrzutów ekranu |
| `android/` | Projekt aplikacji na Androida |
| `desktop/` | Aplikacja na Windows (Electron) |
| `relay-server/` | Szyfrowany przekaźnik synchronizacji (opcjonalny) |
| `push-server/` | Powiadomienia przy zamkniętej aplikacji (opcjonalny) |
| `signaling-server/` | Łączenie urządzeń bezpośrednio (opcjonalny) |
| `docs/` | Dokumentacja techniczna; spis jest w [opis.md](./opis.md) |

Aplikacja jest statyczna. Ustawienia hostingu są w `vercel.json` i `netlify.toml`.

## Licencja

[MIT](./LICENSE)

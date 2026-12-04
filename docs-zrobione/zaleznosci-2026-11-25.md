# Zależności — raport A5.5 (2026-11-25)

Punkt A5.5 z `plan-architektura-2026-11-15.md`: `npm audit` i `knip` jako raport. Usuwanie i aktualizacje idą w osobnych commitach, po decyzji.

## `npm audit`

Stan na 2026-11-25: 16 zgłoszeń, 4 niskie i 12 średnich. W kodzie trafiającym do przeglądarki (`npm audit --omit=dev`) są tylko 4 niskie, wszystkie z łańcucha KaTeX.

| Pakiet | Waga | Gdzie | Poprawka z `npm audit` | Ocena |
|---|---|---|---|---|
| `katex` 0.16 (przez `rehype-katex`, `remark-math`, `micromark-extension-math`) | niska | przeglądarka: wzory w notatkach | `katex@0.19.1`, zmiana łamiąca | Atak wymaga zanieczyszczonego prototypu, czyli wcześniejszego XSS. Ten zamykają CSP z Trusted Types (S1.1) i brak ujść HTML. Proponowane: przejść na KaTeX 0.19 w osobnym kroku, ze sprawdzeniem e2e wzorów (`rehype-katex` musi go przyjąć). |
| `vite-plugin-pwa` → `workbox-build` → `glob`, `minimatch` | średnia | tylko build | `vite-plugin-pwa@1.1.0`, cofnięcie wersji | Dotyczy narzędzia budowania na naszej maszynie, nie aplikacji. Cofanie wtyczki PWA nie ma sensu. Czekamy na nowsze `workbox-build`. |
| `@tailwindcss/typography` → `postcss-selector-parser` | średnia | tylko build | `@tailwindcss/typography@0.5.4`, cofnięcie wersji | Jak wyżej: kwadratowy czas parsowania selektorów w buildzie. Bez działań. |
| `typescript-eslint` i `@typescript-eslint/*` | średnia | tylko lint | dostępna bez zmiany łamiącej | Jedyna poprawka do zrobienia od razu: `npm audit fix` aktualizuje `typescript-eslint`. Potem `npm run lint` i typecheck. |

## `knip` (uruchomiony 2026-12-01)

Konfiguracja w `knip.json`: wejścia aplikacji, Workery, skrypty, e2e i pliki `public/*.js`; pominięte są build Androida, `dist`, dokumentacja i osobne serwery (`push-server`, `relay-server`, `ksef-server`, `signaling-server`). Fonty `@fontsource*`, dane Tesseracta i `tw-animate-css` są wczytywane przez CSS albo skrypt kopiujący, więc knip ich nie widzi — są na liście `ignoreDependencies`. `@codemirror/autocomplete` i `@codemirror/search` zostają jako jawne zależności pakietów `lang-*`.

Uruchomienie: `npx -y knip@5 --reporter compact`.

| Rodzaj | Wynik | Co zrobione |
|---|---|---|
| Nieużywane zależności | `@tailwindcss/typography` (nie ma go w `plugins` Tailwinda, klasy `prose` nic nie robiły) | usunięty |
| Niewpisane zależności | `unified` (`MarkdownRendererImpl.tsx`), `y-protocols` (`yjsSync.ts`) — przychodziły tylko pośrednio | dopisane z dokładną wersją |
| Nieużywane eksporty i typy | 201 eksportów i 285 typów używanych tylko w swoim pliku | usunięte słowo `export` (bez `src/components/ui`, czyli API komponentów shadcn) |
| Martwy kod po usunięciu eksportów | 35 deklaracji, których nie używał nikt, także w pliku (np. `getPlan`, `setPlanStatus`, `dailyOvertimeByDay`, `uniqueAttachmentBytes`, `healthAvailable`) | usunięte razem z osieroconymi importami |
| Podwójne eksporty | `StudyDueRows` (nazwany i domyślny), `CODE_LENGTH` i `CODE_LENGTH_SHORT` | zostawione — domyślny eksport służy `lazy()`, a dwie stałe to świadomy alias |

Sprawdzenie: `npm run typecheck`, `eslint src` (0 błędów), pełny Vitest 4851/4851.
## Do zdecydowania

1. ~~`npm audit fix`~~ — zrobione; 2026-12-04 alert GitHuba zamknięty (`17fd0158`, opis w `docs/opis/jakosc.md`).
2. KaTeX — zostaje 0.16, dopóki `rehype-katex` nie przyjmie nowszego (świadoma decyzja 2026-12-04, `docs/opis/jakosc.md`).
3. ~~Uruchomienie `knip`~~ — zrobione 2026-12-01.

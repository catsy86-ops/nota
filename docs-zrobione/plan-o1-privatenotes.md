# O-1: podział `src/lib/privateNotes.ts` (plan z 2026-12-10)

Punkt O-1 z `docs-zrobione/plan-ostateczny-2026-12-09.md`. Plan przygotował agent `architect` na stanie `bc31a27d…07f2a797`; numery linii dotyczą tego stanu. Zasada: najpierw testy charakteryzujące, potem przenoszenie bez zmiany zachowania, na końcu przegląd `security-reviewer`.

## Stan wspólny: jeden obiekt `VaultSession`

Plik `src/lib/private/session.ts`. Jeden zmienny obiekt `s`, bez osobnych getterów i setterów: zapis `s.x` czyta bieżącą wartość, tak jak dziś domknięcie czyta `let x`.

**Co przechodzi do `s`.**
- Pola: `key`, `sessionEpoch`, `sessionFingerprint`, `locking`, `rekeying`, `ownMetaWrite`, `lockGen`, `version`, `snapshot`, `rejectedMetaLogged`, `listeners`.
- Kolekcje: `cache`, `failed`, `timers`, `removedBlobs`, `decrypting`.
- Funkcje: `fingerprint`, `meta`, `phase`, `isCorrupt`, `emit`, `sessionStill`.

**Zasady.**
- **Bez destrukturyzacji pól prostych.** `const { key } = s` zamraża wartość z chwili przypisania.
- **Moduły to fabryki.** Każdy moduł to `createX(s, deps)` zwracający zwykłe domknięcia, bez klas i `this`. `snapshotRestore.test.ts` przekazuje `pn.reencryptCopy` i `pn.copySession` luzem.
- **Moduły nie importują się nawzajem.** Fasada w `privateNotes.ts` łączy je leniwymi strzałkami, np. `decryptOne: (i, t) => content.decryptOne(i, t)`. Bez tego powstałby cykl treść ↔ odzysk.

## Moduły

| Plik | Co zawiera | Własny stan |
|---|---|---|
| `private/types.ts` (w planie: `errors.ts`) | `VaultPhase`, `VaultSnapshot`, `Entry`, `PrivateNotesOptions`, `VaultThrottledError`, `VaultUnreadableError`, `LockNoteResult`, `RekeyOptions`, `ChainPolicy`, typy `VaultFile*`. `privateNotes.ts` eksportuje je dalej. | — |
| `private/keyChain.ts` (bez stanu) | stałe łańcucha; `writeRetiredLocal`, `readRetiredLocal`, `sha256Hex`; `readChain(store, k, fp, raw)`, `localChain(k, fp, have, now, deadline?)`, `decryptWithAny`; `kdfMeta`, `refuseEpochOnly`, `keepPrevHeader` | — |
| `private/contentIO.ts` | `schedule`, `enqueue`, `listBlobs`, `remoteManifest`, `writeNow`, `flush`, `decryptOne`, `ensureDecrypted`, `decryptAll`, `migrateToV2`, `scheduleCompaction`, sink zapisu | `chain`, `compactTimer` |
| `private/recovery.ts` (K3) | od `tryRetired` do `maintainRetired`, `clearRetiredSession`, `recoveredInfo`, `confirmRecovered`. Na zewnątrz tylko `openKeys()`, `retrying()` i `forgetSeen(mk)`. | stan `retired*`, `tokenTags`, `retryRun`, `retryAgain`, `retiredChain`, `recovered*` |
| `private/foreign.ts` (K4) | `foreignOffer`, `foreignHeaders`, `opensFailed`, `recoverForeign(+Locked)` | `offeredFps` |
| `private/lifecycle.ts` | liczniki prób, `adoptKey`, `setup`, `unlock`, `adoptVerifiedMeta`, passkeye, kod awaryjny, `lock`, `dropSession` | — |
| `private/rekey.ts` | `rekey`, `rekeyInner`, `changePassword`, `resetPasswordWithRecovery`, `backupRetired` | — |
| `private/noteOps.ts` | `lockNote`, `removeLock`, `duplicate`, `reencryptCopy`, `sealCopy`, `copySession`, `adoptCopy`, `createNote` | — |
| `private/vaultFileOps.ts` (K6.3) | pliki skarbca | — |

**Co zostaje w `privateNotes.ts`.** Fasada, zwracany obiekt, singleton i słuchacz `visibilitychange`. Kolejność budowy się nie zmienia:
1. początkowy `snapshot`,
2. `observeVaultMeta`,
3. `versions.setBlocker`,
4. `setLockedWriteSink`.

## Kolejność commitów

Po każdym kroku:
- `npx vitest run src/lib/privateNotes src/lib/private src/lib/snapshotRestore.test.ts`
- `npm run typecheck`

| Krok | Co | Kiedy |
|---|---|---|
| 0 | Testy charakteryzujące (lista niżej) | teraz |
| 1 | `errors.ts` i ponowne eksporty | teraz |
| 2 | `keyChain.ts`; `store` i `now` jako jawne argumenty | teraz |
| 3 | `session.ts`: tylko zamiana `x` → `s.x` wewnątrz jednego domknięcia. Najbardziej ryzykowny krok mechaniczny, w osobnym commicie. | teraz |
| 4 | `vaultFileOps.ts` | teraz |
| 5 | `noteOps.ts` | teraz |
| 6 | `contentIO.ts`: `enqueue` i `chain` w jednym miejscu | teraz |
| 7 | `recovery.ts` | po przeglądzie bezpieczeństwa |
| 8 | `foreign.ts` | po przeglądzie bezpieczeństwa |
| 9 | `lifecycle.ts` | po przeglądzie bezpieczeństwa |
| 10 | `rekey.ts` | po przeglądzie bezpieczeństwa |
| 11 | opis w `docs/opis/` | na końcu |

Kroki 3–6 nie zmieniają logiki, ale przegląd czyta je jako jeden diff. Kroki 7–10 dotyczą strażników opisanych niżej i kodu sprawdzanego w przeglądach K3, K4, K7 i K8, dlatego czekają. Przegląd czyta diff kroku 3 razem z nimi.

## Testy charakteryzujące (krok 0)

| Co sprawdzić | Wzór |
|---|---|
| **Wspólna kolejka zapisu.** `flush()` czeka na `rewriteRecovered` w kolejce, a ten zapis nie biegnie równolegle z `writeNow`. | `k3.test.ts:75` |
| **`lockGen` z chwili wywołania.** `changePassword(…)`, a zaraz potem synchronicznie `lock()` → skarbiec zostaje zablokowany. To samo dla `resetPasswordWithRecovery`. | `k7.test.ts:131` |
| **`ownMetaWrite`.** Odblokowanie z śmieciami w łańcuchu (zapis z `maintainRetired`) → `phase() === "unlocked"`. Po `recoverForeign` skarbiec też dalej odblokowany. | `k3.test.ts:161`, `k4.test.ts:50` |
| **Strażnicy `rekeying`.** W trakcie `changePassword`: `duplicate` i `sealCopy` → `null`, `lockNote` → `"changed"`, `addVaultFiles` → `"session-locked"`, `unlock` rzuca „Trwa zmiana hasła”. | `privateNotes.test.ts:639` |
| **`copySession()`.** Fałsz po `lock()` i po `changePassword`. | — |
| **Kolejność `emit`.** Słuchacz widzi `unlocked → locking → locked` przy `lock()`. | `k3.test.ts:242` |
| **`retryAgain`.** Wpis `retired:*` dopisany w trakcie ponowienia uruchamia drugi przebieg. | `k3.test.ts:102` |
| **Zegary.** Jeden komunikat na N odzysków (300 ms); `lockNote` → `compactPersistence` po 1500 ms. | — |
| **`ensureDecrypted`.** Dwa wywołania naraz → jedno odszyfrowanie. | — |
| **`offeredFps`.** Komunikat „inny skarbiec” raz na nagłówek, także przy dwóch odblokowaniach. | — |

## Pułapki przy przenoszeniu

- **Wartości domyślne liczone przy wywołaniu.** `gen0 = lockGen`, `raw = store.getRetiredEntries()`, `deadline = now() − …` muszą zostać parametrami domyślnymi, nie stałymi z chwili budowy fabryki.
- **`gen0` przed blokadą.** `const gen0 = lockGen` zostaje przed `withExclusiveLock`.
- **Jedna kolejka.** Osobny `enqueue` w `recovery.ts` rozbiłby szeregowanie, a żaden dzisiejszy test by tego nie złapał. `flush` czyta kolejkę po swojej pętli.
- **Zasłonięte nazwy.**
  - `chain` to także parametr `ChainPolicy` (`rekey`, `rekeyInner`) i zmienna lokalna w `foreignHeaders`.
  - `meta` to także zmienna lokalna w sinku i w `lockNote`.
  - Zamiana „na ślepo” na `s.chain` czy `s.meta()` zmieniłaby znaczenie.
- **Kolekcje podmieniane, nie zmieniane.** `retiredKeys` i `retiredView` dostają nowe tablice, więc nie wolno wydawać ich przez referencję — tylko przez getter.
- **`ownMetaWrite` synchronicznie.** Flaga ustawiana jest w `try`/`finally` wokół synchronicznych `store.updateRetired` i `rekeyVault`. Każdy `await` w tym oknie ją psuje.
- **`lock` i `dropSession` celowo różne.** Tylko `lock` czyści `removedBlobs`. Żadne nie czyści `offeredFps`, `compactTimer` ani `recoveredTimer`. Nie łączyć ich we wspólne „wyczyść sesję”.
- **Moduły bez efektów przy imporcie.** Nie przechwytywać też `setTimeout` do stałej — wtedy `vi.useFakeTimers` nie przejmie zegarów.
- **Kolejność emisji.**
  - `lock` emituje zaraz po `locking = true`, przed czekaniem 40 ms.
  - `ensureDecrypted` najpierw kasuje wpis `decrypting`, potem emituje.
  - `resetPasswordLocked` robi po kolei `failed.clear()`, `decryptAll`, `emit`.

Cel: fasada ok. 150 linii, żaden moduł ponad ok. 300.

## Stan

- 2026-12-10: krok 0 (`f1c32964`), krok 1 (`d8c8f2c6`, `private/types.ts`), krok 2 (`private/keyChain.ts`; w fabryce zostały cienkie funkcje-opakowania `readChain`, `localChain`, `decryptWithAny` o tych samych nazwach). Dalej: krok 3 (`VaultSession`).
- 2026-12-11: krok 3 (`private/session.ts`, `createVaultSession`; zamiana `x` → `s.x` skryptem na API kompilatora TS — rozwiązuje symbole, więc zasłonięte `meta` i `chain` zostały nietknięte; 364 odwołania). Krok 4 (`private/vaultFileOps.ts`, `createVaultFileOps(s, store, { writeNow })`). Krok 5 (`private/noteOps.ts`, `createNoteOps(s, store, { versions, now, listBlobs, scheduleCompaction })`). Krok 6 (`private/contentIO.ts`, `createContentIO(s, store, { writeDelayMs, now, tryRetired, adoptRecovered })`; fabryka rejestruje sink zapisu, `chain` i `compactTimer` tylko tam). `privateNotes.ts` 1542 → 967 linii. Przegląd kroków 3–6 bez ustaleń (sekcja niżej). Krok 7 (`private/recovery.ts`, `createRecovery(s, store, { now, enqueue, listBlobs, decryptOne, schedule })`; na zewnątrz `openKeys()`, `retrying()`, `forgetSeen(mk)`; w `rekeyInner` otwarte klucze zbierane do osobnej tablicy, bo getter zwraca `readonly`). Krok 8 (`private/foreign.ts`, `createForeign(s, store, { now, minIterations, readChain, localChain, retrying, forgetSeen, reloadRetiredAndRetry })`; `offeredFps` żyje w fabryce i wychodzi przez referencję — zbiór nigdy nie jest podmieniany). Krok 9 (`private/lifecycle.ts`, `createLifecycle(s, store, { iterations, minIterations, now, loadRetired, decryptAll, migrateToV2, maintainRetired, flush, clearRetiredSession, foreignOffer, offeredFps })`; obserwator meta woła `lock` leniwie — rejestracja `observe` nie odpala go synchronicznie). Krok 10 (`private/rekey.ts`, `createRekey(s, store, { … })` — `changePassword`, `resetPasswordWithRecovery`, `backupRetired`). `privateNotes.ts`: 150 linii (fasada), żaden moduł ponad 300. Krok 11: opis w `docs/opis/osobiste.md` („Skarbiec — podział sesji na moduły”). O-1 ZAMKNIĘTY.

## Przegląd bezpieczeństwa kroków 3–6 (2026-12-11)

Agent `security-reviewer`, diff `ddac7ab3..a4dee58c`: brak ustaleń (ciała funkcji przeniesione dosłownie; kolejka zapisu, kolejność budowy, strażnicy i zasłonięte nazwy bez zmian). Kroki 7–10: zgoda, z pułapkami:

- **7 recovery.** `retiredKeys`, `retiredView`, `retryRun` są podmieniane — `rekeyInner`, obserwator meta i `foreignOffer` czytają je przez getter. `rewriteRecovered` dostaje `enqueue` z `contentIO`. Fabryka po `createContentIO`, zależności w obie strony przez opakowania. `clearRetiredSession` i `seenRetired.delete(mk)` (z `recoverForeign`) jako metody. W `maintainRetired` sprawdzenie strażników i `updateRetired` bez `await` pomiędzy.
- **8 foreign.** W `recoverForeignLocked` sprawdzenie i zapis bez `await` pomiędzy; `offeredFps` poza czyszczeniem sesji; lokalne `chain` w `foreignHeaders` zostaje.
- **9 lifecycle.** `lock` ≠ `dropSession`; `emit` przed czekaniem 40 ms; obserwator meta woła `lock` i `reloadRetiredAndRetry` przez opakowania; sprawdzenie `rekeying` na początku `adoptVerifiedMeta`.
- **10 rekey.** `ownMetaWrite` tylko wokół synchronicznego `rekeyVault`; porównanie `lockGen0` po zapisie, przed `s.key = …`; `late` czyta `retiredKeys` w chwili wywołania; `resetPasswordLocked`: `failed.clear()` → `decryptAll` → `emit`.

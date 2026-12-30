# Spisy danych lokalnych (D0.2–D0.4)

Stan na 2026-11-23. Spisy do planu `docs-zrobione/plan-migracje-yjs-2026-11-15.md` (Etap D0). Zasady zmian kształtu danych są w `docs/dane-wersje.md`. Spis map Yjs (D0.1) pilnuje test `src/lib/docMapsInventory.test.ts`.

## D0.2: bazy IndexedDB i pamięć podręczna

Nazwy baz są w kodzie tylko w rejestrze `IDB` (`src/lib/storage/names.ts`). Awaryjny reset w `ErrorBoundary` kasuje `IDB_RESET`, czyli wszystkie bazy poza kolejką zdjęć. Strażnik `src/lib/storage/idbNames.test.ts` sprawdza, że żaden moduł nie otwiera bazy po literale i że każda baza z rejestru jest w tej tabeli.

| Baza / magazyn | Moduł | Zawartość | Brak lub uszkodzenie |
|---|---|---|---|
| `kaczy-yjs-v1` (y-indexeddb) | `src/lib/yjsStore.ts`, podmiana: `src/lib/yjs/docFile.ts` | Cały dokument Yjs (notatki, Praca, Grafik, Długi…) | Pusty dokument; dane wracają z synchronizacji albo kopii. `ErrorBoundary` pozwala ją usunąć. |
| `kaczy-images-v1` / `images` | `src/lib/imageStore.ts` | Obrazy notatek (SHA-256 → Blob) | Notatka pokazuje brakujący obraz; hash zostaje w `imageHashes`, obraz może wrócić z kopii ZIP lub z innego urządzenia. |
| `kaczy-images-v1-thumbs` / `thumbs` | `src/lib/imageStore.ts` | Miniatury | Odtwarzane z obrazów. |
| `keyval-store` (domyślny `idb-keyval`) | kilka modułów | Klucze niżej | Zależnie od klucza. |
| ↳ `kaczy.versions.<id notatki>` | `src/lib/versionsStore.ts` | Historia wersji notatki (tylko to urządzenie) | Brak historii; notatka bez zmian. |
| ↳ `kaczy.notes.v1`, `kaczy.labels.v1`, `kaczy.folders.v1` | `src/lib/notesStore.ts` | Dawny magazyn sprzed Yjs — tylko źródło migracji | Nic — migracja pomija. |
| ↳ `kaczy.images.v1`, `kaczy.images.v2:<id>` | `src/lib/yjs/migrations.ts` | Dawne obrazy jako data URL — tylko źródło migracji, kasowane po przeniesieniu | Nic. |
| ↳ `kaczy.backupFileHandle` | `src/lib/backupFileHandle.ts` | Uchwyt pliku kopii (File System Access) | Kopia pyta o plik od nowa. |
| ↳ `kaczy.backupKey` | `src/lib/backup/backupKey.ts` | Klucz szyfrowania kopii `{ meta, key }`: niewyodrębnialny `CryptoKey` i jego opakowanie hasłem i kodem awaryjnym. Poza kopią i synchronizacją. | Przy znaczniku `kaczy.backupSeal.v1` = `1` kopie się nie robią, dopóki nie ustawi się hasła od nowa. Starsze pliki otworzy hasło. |
| ↳ `kaczy.folderSyncHandle` | `src/lib/folderSync/controller.ts` | Uchwyt folderu `.md` (Faza 7, File System Access) | Karta prosi o wybór folderu od nowa; pliki i manifest `.notki/stan.json` w folderze zostają, więc ponowny wybór tego samego folderu niczego nie dubluje. |
| `kaczy-voice-fragments` / `fragments` (idb-keyval) | `src/lib/voiceFragments.ts` | Fragmenty trwającego nagrania głosowego: klucz `<id>/<numer>`, wartość `{ bytes, type, startedAt, at }`; znikają po zapisie nagrania albo decyzji użytkownika | Nic, gdy nie ma przerwanego nagrania; inaczej przepada. Poza kopią i synchronizacją. Reset w `ErrorBoundary` ją kasuje. |
| `kaczy-photo-queue` / `photos` (idb-keyval) | `src/lib/study/photoQueue.ts` | Zdjęcia z przycisków „Zdjęcie” czekające na zmniejszenie i wpis (R4.2): `{ file, site, stage?, caption?, ok?, fault?, target?, at, unreadable? }` (`target`: punkt, usterka, szkic albo edycja, z którego zdjęcie pochodzi; starsza wersja go pomija i robi zwykły wpis), klucz `<at>-<uuid>`; wpis znika po zapisie | Kolejka pusta; zdjęcia jeszcze niezapisane przepadają. Uszkodzony wiersz jest usuwany przy ponowieniu. Poza kopią i synchronizacją; reset w `ErrorBoundary` jej nie kasuje (zaległe zdjęcia dopiszą się do nowego dokumentu). |
| `kaczy-relay` / `state` | `src/lib/sync/relayRuntime.ts` | Stan przekaźnika E2E (kursory, kolejka) | Pełne pobranie z przekaźnika przy następnym połączeniu. Reset w `ErrorBoundary` kasuje ją razem z dokumentem — stary kursor przy pustym dokumencie pominąłby pełne pobranie (do 2026-12-13 zostawała). |
| `kaczy-note-index-v1` / `index` | `src/workers/noteSearchHandlers.ts` | Zrzut indeksu wyszukiwania (MiniSearch) z odciskami | Indeks budowany od nowa w Workerze. |
| `notki-ai-embeddings-v1` / `vectors` (idb-keyval) | `src/workers/embedHandlers.ts` | Osadzenia notatek dla szukania po znaczeniu (Faza 9): `{ model, fp, vecs: Float32Array }`, klucz = id notatki; notatki prywatne i kosz nie trafiają | Indeks liczony od nowa w tle. Wpis z innym `model` usuwany przy wczytaniu. Poza kopią i synchronizacją; „Usuń model” go czyści. |
| `notki-plan-vector-v1` / `vectors` (idb-keyval) | `src/lib/plans/dxf/vectorCache.ts` | Sparsowane rysunki DXF analiz Planów (Fala 0.3): klucz = `ref` pliku (SHA-256), wpis `{ v, r: DxfResult }` (odcinki warstw jako `Float32Array`), osobny klucz `lru` z czasem użycia; najwyżej 4 rysunki | Rysunek parsowany od nowa z pliku w `kaczy-images-v1`. Wpis w innym kształcie pomijany. Rysunki ponad limit, bez znacznika i plików usuniętych z magazynu sprzątane przy każdym zapisie i odczycie (jedna transakcja). Poza kopią i synchronizacją; reset w `ErrorBoundary` ją kasuje. |
| `kaczy-push-keys` / `keys` (wersja 1, gołe API) | `src/lib/push/seal.ts`, `public/sw-notifications.js` | Klucz do szyfrowania treści push (`content-v1`), kolejka ponowień (`resend`) | Powiadomienia push bez treści do czasu ponownego włączenia. |
| Cache `share-inbox-v1` | `public/sw-share.js` | Pliki udostępnione do aplikacji, przed odebraniem | Udostępnienie przepada; użytkownik udostępnia ponownie. |
| Cache `notki-ai-e5s-761b726d` | `src/lib/ai/modelCache.ts` | Pliki modelu e5 (ONNX, tokenizer, silnik WASM), sprawdzone SHA-256 przy pobraniu | Funkcja czeka na „Pobierz model”; przerwane pobranie zostawia tylko pliki już sprawdzone. |
| Cache `notki-push` | `public/sw-notifications.js`, `src/lib/push/shown.ts` | Ostatnie 200 pokazanych powiadomień (bez dubli) | Możliwy dubel powiadomienia. |
| Cache Workboxa (`ocr-engine`, `mermaid-engine`, `pdf-engine`, `pdf-fonts`, `skin-fonts`, `html-navigations`, `static-assets`, `media-assets`) | `vite.config.ts` | Zasoby aplikacji | Pobierane z sieci. |

Bez wersji schematu są wszystkie bazy `idb-keyval` (zawsze wersja 1). `docFile.ts` podnosi wersję bazy dokumentu tylko po to, żeby zamknąć ją w innych kartach przy podmianie — numer nic nie znaczy dla formatu.

## D0.3: klucze `localStorage`

Klucze z literałów w `src/` (bez testów); że niczego nie brakuje, pilnuje `src/lib/storage/keysInventory.test.ts` (rejestr `names.ts`); nazwy z `${…}` to rodziny kluczy. Kolumna „W kopii” mówi, czy klucz wchodzi do pełnej kopii JSON (`SETTINGS_KEYS` w `src/lib/backup/build.ts` z `APPEARANCE_KEYS` z `src/lib/appearanceCode.ts`). Walidację przy odczycie każdego klucza opisze rejestr kluczy (D6.1) — tu jej nie spisano, bo wymaga przeczytania każdego czytnika.

| Klucz | Moduły | W kopii |
|---|---|---|
| `kaczy-notes-data` | `lib/notesStore.ts` | — |
| `kaczy-notes-folders` | `lib/notesStore.ts` | — |
| `kaczy-notes-labels` | `lib/notesStore.ts` | — |
| `kaczy-notes-versions` | `lib/versionsStore.ts` | — |
| `kaczy-theme` | `hooks/useTheme.ts`, `lib/appearanceCode.ts`, `lib/appearancePresets.ts` … | tak |
| `kaczy:badge.enabled` | `lib/storage/names.ts`, `lib/overdueBadge.ts` | tak |
| `kaczy:guide` | `lib/guides.ts` | — |
| `kaczy:review.closed` | `lib/weeklyReview.ts` | — |
| `kaczy:review.day` | `lib/storage/names.ts`, `lib/weeklyReview.ts` | tak |
| `kaczy:review.snoozeUntil` | `lib/weeklyReview.ts` | — |
| `kaczy:shifts` | `lib/shifts/store.ts` | — |
| `kaczy:shifts.active` | `lib/shifts/store.ts` | — |
| `kaczy:shifts.eveningNudge` | `lib/shifts/eveningNudge.ts` | — |
| `kaczy:shifts.eveningNudged` | `lib/shifts/eveningNudge.ts` | — |
| `kaczy:shifts.icsExported` | `lib/shifts/ics.ts` | — |
| `kaczy:tour` | `components/AppSidebar.tsx`, `components/BottomNav.tsx`, `components/OnboardingTour.tsx` | — |
| `kaczy.accent.v1` | `lib/accent.ts`, `lib/appearanceCode.ts` | tak |
| `kaczy.achievements.v1` | `lib/achievements.ts`, `lib/storage/names.ts` | tak (osobne pole) |
| `kaczy.alarms.v1` | `lib/reminders/sink.ts` | — |
| `kaczy.alarms.plan.v1` | `lib/reminders/nativeSink.ts` (postawione alarmy systemowe, APK) | — |
| `kaczy.appearance.advanced.v1` | `components/settings/AppearanceSettings.tsx` | — |
| `kaczy.appearance.slot.${n}.v1` | `lib/appearancePresets.ts` | — |
| `kaczy.autoBackupDone` | `hooks/useBackupReminders.ts` | — |
| `kaczy.backdrop.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/backdrop.ts` | tak |
| `kaczy.backupFileLast.v1` | `lib/backupFileHandle.ts` | — |
| `kaczy.backupNudge` | `hooks/useBackupReminders.ts` | — |
| `kaczy.backupSeal.v1` | `lib/backup/backupKey.ts` | — |
| `kaczy.badge.inbox.v1` | `lib/overdueBadge.ts` | — |
| `kaczy.bottomSlot.v1` | `lib/bottomSlot.ts` | — |
| `kaczy.calendar.dayView` | `components/calendar/DayPanel.tsx` | — |
| `kaczy.calendar.layers` | `lib/calendarLayers.ts` | — |
| `kaczy.calendar.phoneView` | `components/calendar/ReminderCalendarView.tsx` | — |
| `kaczy.clients.importDismissed.v1` | `components/clients/ClientsView.tsx` | — |
| `kaczy.confirmPrefs.v1` | `lib/confirmPrefs.ts`, `lib/storage/names.ts` | tak |
| `kaczy.customTheme.v1` | `lib/appearanceCode.ts`, `lib/customTheme.ts` | tak |
| `kaczy.data.cleared.v1` | `lib/docReplaceCore.ts` | — |
| `kaczy.dataloss.dismissed.v1` | `components/DocReplaceBanners.tsx` | — |
| `kaczy.daySig.written.v1` | `components/skins/DaySignature.tsx` | — |
| `kaczy.dayDone.v1` | `lib/dayDone.ts` | — |
| `kaczy.autoUpdate.v1` | `lib/storage/names.ts`, `lib/autoUpdate.ts` | tak |
| `kaczy.apkUpdate.v1` | `lib/storage/names.ts`, `lib/native/apkUpdate.ts` | nie |
| `kaczy.debts.formOpen.v1` | `components/debts/DebtsView.tsx` | — |
| `kaczy.debts.payment.v1` | `lib/storage/names.ts`, `lib/debts/payment.ts` | — (wrażliwy, L2.3) |
| `kaczy.debtsHideAmounts.v1` | `lib/debts/hideAmounts.ts` | — |
| `kaczy.device.id.v1` | `lib/deviceRegistry.ts` | — |
| `kaczy.dictation.consent` | `lib/dictationConsent.ts` | — |
| `kaczy.dictation.local.v1` | `lib/localSpeech.ts` | — |
| `kaczy.doc.generation.v1` | `lib/docReplaceCore.ts` | — |
| `kaczy.docformat.ignore.v1` | `lib/docFormat.ts` | — |
| `kaczy.draft.v1` | `components/AddNoteBar.tsx` | `Draft` (`lib/noteDraft.ts`); od 2026-12-15 opcjonalne `reminderAllDay: true` (starsza wersja pomija) |
| `kaczy.drafts.v1` | `components/AddNoteBar.tsx` | odłożone szkice — ten sam `Draft` co `kaczy.draft.v1` |
| `kaczy.effectsSettings.defaults2` | `lib/effectsSettings.ts` | — |
| `kaczy.effectsSettings.v1` | `lib/effectsSettings.ts`, `lib/storage/names.ts` | tak |
| `kaczy.fab.hint.v1` | `components/BottomNav.tsx` | — |
| `kaczy.fab.last.v1` | `lib/fabRecent.ts` | — |
| `kaczy.features.v1` | `lib/storage/names.ts`, `lib/featureFlags.ts` | tak |
| `kaczy.font.v1` | `lib/appearanceCode.ts`, `lib/appFont.ts` | tak |
| `kaczy.frames.look.v1` | `lib/appearanceCode.ts`, `lib/frameLook.ts` | tak |
| `kaczy.frames.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/frames.ts` | tak |
| `kaczy.glow.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/glowLook.ts` | tak |
| `kaczy.guides.force` | `lib/guides.ts` | — |
| `kaczy.guides.seen.v1` | `lib/guides.ts` | — |
| `kaczy.hiddenViews.v1` | `lib/hiddenViews.ts` | — |
| `kaczy.idb.migrated.v1` | `lib/notesStore.ts` | — |
| `kaczy.import.last.v1` | `lib/import/commit.ts` | — |
| `kaczy.installBanner.dismissed.v1` | `components/InstallBanner.tsx` | — |
| `kaczy.study.issuedNumbers.v1` | `lib/ksef/issuedNumbers.ts` | — |
| `kaczy.ksef.deviceId.v1` | `lib/ksef/sellerPrefs.ts` | — |
| `kaczy.ksef.series.v1` | `lib/ksef/sellerPrefs.ts` | — |
| `kaczy.lastAutoExport` | `lib/backupReminder.ts` | — |
| `kaczy.lastOpened.v1` | `lib/lastOpened.ts` | — |
| `kaczy.lastSeen.v1` | `lib/resumeView.ts` | — |
| `kaczy.lastSeenVersion.v1` | `lib/whatsNew.ts` | — |
| `kaczy.legacyRoomIdle.v1` | `lib/legacyRoomIdle.ts` | — |
| `kaczy.level.offset.v1` | `components/study/LevelMeter.tsx` | — |
| `kaczy.logo.drawn.v1` | `components/NotkiLogo.tsx` | — |
| `kaczy.migrations.failures.v1` | `lib/migrations/start.ts` | — |
| `kaczy.migrations.giveup.v1` | `lib/migrations/start.ts` | — |
| `kaczy.motion.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/storage/names.ts` … | tak |
| `kaczy.olderDeviceBanner.v1` | `components/sync/OlderDeviceBanner.tsx` | — |
| `kaczy.oled.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/oled.ts` | tak |
| `kaczy.plans.invert.v1` | `components/plans/PlanEditor.tsx` | — |
| `kaczy.plans.rotateHint.v1` | `components/plans/PlanEditor.tsx` | — |
| `kaczy.push.token.v1` | `lib/push/prefs.ts` | — |
| `kaczy.push.summary.v1` | `lib/push/summary.ts` | — |
| `kaczy.push.v1` | `lib/push/prefs.ts` | tak (push wyłączany) |
| `kaczy.recentCommands.v1` | `lib/recentCommands.ts` | — |
| `kaczy.recentSearches.v1` | `lib/recentSearches.ts` | — |
| `kaczy.relay.v1` | `lib/sync/relayRuntime.ts` | — |
| `kaczy.reminder.lastTime` | `lib/reminderTime.ts` | — |
| `kaczy.reminderLeads.v1` | `lib/reminderLead.ts` | — |
| `kaczy.reminderDone.v1` | `lib/reminderDone.ts` | — |
| `kaczy.remindersLayout.v1` | `lib/remindersLayout.ts` | — |
| `kaczy.restore.pending.v1` | `lib/docReplaceCore.ts` | — |
| `kaczy.restore.result.v1` | `lib/docReplaceCore.ts` | — |
| `kaczy.restore.running.v1` | `lib/restoreMarker.ts` | — |
| `kaczy.savedFilters.v1` | `lib/savedFilters.ts` | — |
| `kaczy.seasonTheme.v1` | `lib/appearanceCode.ts`, `lib/storage/names.ts`, `lib/seasonTheme.ts` | tak |
| `kaczy.sectionColors.v1` | `lib/appearanceCode.ts`, `lib/sectionColors.ts` | tak |
| `kaczy.errors.log.v1` | `lib/diagnostics.ts` (Q1.6, pierścień 50 nieobsłużonych błędów) | — |
| `kaczy.security.log.v1` | `lib/diagnostics.ts` | — |
| `kaczy.shape.v1` | `lib/appearanceCode.ts`, `lib/shape.ts` | tak |
| `kaczy.share.last` | `lib/shareTarget.ts` | — |
| `kaczy.shifts.layout.v1` | `components/shifts/ShiftsView.tsx` | — |
| `kaczy.shifts.moveHint.v1` | `components/shifts/ShiftsView.tsx` | — |
| `kaczy.sidebarGroups.v1` | `components/AppSidebar.tsx` | rekord nazwa → zwinięta: grupy paska (`codziennie`, `etykiety`, …) i od 2026-12-15 gałęzie etykiet (`etykieta:<ścieżka>`); kształt bez zmian |
| `kaczy.sig.dawn.v1` | `lib/skinSignal.ts` | — |
| `kaczy.siteMode.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/storage/names.ts` … | tak |
| `kaczy.skin.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/skins.ts` | tak |
| `kaczy.skinSchedule.v1` | `lib/appearanceCode.ts`, `lib/skinSchedule.ts` | tak |
| `kaczy.skinScheme.v1` | `hooks/useTheme.ts`, `lib/appearanceCode.ts`, `lib/appearancePresets.ts` … | tak |
| `kaczy.snapshot.last.v1` | `components/DocReplaceBanners.tsx`, `lib/dailySnapshot.ts` | — |
| `kaczy.snapshot.status.v1` | `lib/dailySnapshot.ts` | — |
| `kaczy.startView.v1` | `lib/startView.ts` | — |
| `kaczy.startView.session` (`sessionStorage`) | `lib/startView.ts` | — |
| `kaczy.study.author.v1` | `lib/storage/names.ts`, `lib/study/companyPrefs.ts` | tak |
| `kaczy.study.bankAccount.v1` | `lib/storage/names.ts`, `lib/study/companyPrefs.ts` | — |
| `kaczy.study.boardColumn.v1` | `components/study/StudyBoard.tsx` | — |
| `kaczy.study.catalog.v1` | `lib/study/catalog.ts` | — |
| `kaczy.study.companyLogo.v1` | `lib/storage/names.ts`, `lib/study/companyLogo.ts` | tak |
| `kaczy.study.companyName.v1` | `lib/storage/names.ts`, `lib/study/companyPrefs.ts` | tak |
| `kaczy.study.draft.v1` | `lib/study/keys.ts` | — |
| `kaczy.study.runningTests.v1` | `lib/study/parkedTests.ts` (trwające próby szczelności odłożone ze szkicu, 1.7) | — |
| `kaczy.clock.seen.v1` | `lib/clockGuard.ts` (1.H: ostatnio widziany czas urządzenia i chwila wykrycia skoku) | — |
| `kaczy.study.edits.v1` | `lib/study/keys.ts` (`editDraft.ts`: niezapisane poprawki wpisów, id wpisu → formularz i wpis sprzed edycji, najwyżej 20) | — |
| `kaczy.study.entryPick.v1` | `components/study/EntryCheck.tsx` | — |
| `kaczy.study.stageTemplates.v1` | `lib/study/stageTemplateStore.ts` (B2.9: własne szablony wpisu per etap; w kopii) | Wbudowane szablony. |
| `kaczy.study.fingerprints.v1` | `lib/study/fingerprintStore.ts` | — |
| `kaczy.study.learnShown.v1` | `lib/study/tab.ts` | — |
| `kaczy.study.workSetupDone.v1` | `lib/study/workSetup.ts` | — |
| `kaczy.study.mileage.v1` | `lib/storage/names.ts`, `lib/study/companyPrefs.ts` | tak |
| `kaczy.study.sitePatterns.v1` | `lib/study/sitePatterns.ts` (R4.4, wzorce budów) | tak |
| `kaczy.study.prices.v1` | `lib/storage/names.ts`, `lib/study/pricingStore.ts` | tak |
| `kaczy.study.newPerDay.v1` | `lib/study/learnPrefs.ts` (NA1, nowe pytania dziennie) | — |
| `kaczy.study.reportGeo.v1` | `lib/study/reportPrefs.ts` (PR5, linki do map w raporcie) | — |
| `kaczy.study.oneHand.v1` | `lib/study/oneHandPrefs.ts` (R4.1) | — |
| `kaczy.study.oneHandOffered.v1` | `lib/study/oneHandPrefs.ts` (R4.1) | — |
| `kaczy.study.pricing.v1` | `lib/storage/names.ts`, `lib/study/pricingStore.ts` | tak |
| `kaczy.study.quoteTerms.v1` | `lib/storage/names.ts`, `lib/study/companyPrefs.ts` | tak |
| `kaczy.study.reportNudges.v1` | `lib/study/reportNudgePrefs.ts` | — |
| `kaczy.study.reportNudged.v1`, `kaczy.study.weekReportNudged.v1` | `lib/study/reportNudge.ts` (dzień i tydzień ostatniego przypomnienia o raporcie) | — |
| `kaczy.study.seller.v1` | `lib/storage/names.ts`, `lib/ksef/sellerPrefs.ts` | tak |
| `kaczy.study.siteArrival.v1` | `lib/study/siteArrivalPrefs.ts` | — |
| `kaczy.study.siteArrivalAsked.v1` | `components/study/SiteArrivalPrompt.tsx` | — |
| `kaczy.study.tab.v1` | `lib/study/tab.ts` | — |
| `kaczy.study.myRate.v1` | `lib/study/myRate.ts` (zarobek, składki, koszty i godziny do „Mojej stawki”) | tak |
| `kaczy.study.trades.v1` | `lib/study/tradePrefs.ts` (włączone branże Pracy i domyślna dla nowych budów) | tak |
| `kaczy.study.invoicing.v1` | `lib/study/invoicing.ts` („Wystawiam faktury”) | tak |
| `kaczy.study.usage.v1` | `lib/study/usage.ts` | — |
| `kaczy.study.weather.v1` | `lib/study/weatherPrefs.ts` | — |
| `kaczy.study.journalFilter.v1` (`sessionStorage`) | `components/study/StudyJournal.tsx` | — |
| `kaczy.study.v1` | `components/settings/BackupSettings.tsx`, `lib/storage/names.ts`, `lib/study/keys.ts` … | tak (z dokumentu) |
| `kaczy.swipeHints.v1` | `lib/swipeHint.ts` | — |
| `kaczy.sync.deviceName` | `lib/yjsSync.ts` | — |
| `kaczy.sync.rekey.v1` | `lib/sync/rekey.ts` | — |
| `kaczy.sync.seen.v1` | `lib/syncSeen.ts` | — |
| `kaczy.sync.synced.v1` | `lib/syncSeen.ts` (ostatnia wymiana z każdym urządzeniem) | — |
| `kaczy.sync.v1` | `lib/storage/names.ts`, `lib/yjsSync.ts` | — |
| `kaczy.sync.v2only.v1` | `lib/sync/v2Window.ts` | — |
| `kaczy.checklistFolds.v1` | `lib/checklistFolds.ts` (id zwiniętych podzadań, do 200 notatek) | — |
| `kaczy.templates.v1` | `lib/customTemplates.ts`, `lib/storage/names.ts` | tak |
| `kaczy.textSize.v1` | `lib/appearanceCode.ts`, `lib/appearancePresets.ts`, `lib/textSize.ts` | tak |
| `kaczy.themeHours.v1` | `lib/themeHours.ts`, `lib/appearanceCode.ts`, `public/prepaint.js` | tak |
| `kaczy.today.timeline.v1` | `components/review/TodayTimeline.tsx` | — |
| `kaczy.todayCards.v1` | `lib/todayCards.ts` | — |
| `kaczy.todayNudgeAt` | `hooks/useDailyWeeklyNudges.tsx` | — |
| `kaczy.todaySnoozeUntil` | `hooks/useDailyWeeklyNudges.tsx` | — |
| `kaczy.tour.seen.v1` | `lib/guides.ts` | — |
| `kaczy.training.deloadDismissed.v1` | `lib/training/deload.ts` (C2.5, poniedziałek tygodnia z odrzuconą podpowiedzią) | — |
| `kaczy.training.restSeconds.v1` | `lib/training/restPrefs.ts` | — |
| `kaczy.training.logDraft.v1` | `lib/training/logDraft.ts` (wpisane, niezapisane serie; znika po zapisie albo odrzuceniu) | — |
| `kaczy.training.session.v1` | `lib/training/sessionDraft.ts` (1.10, trening w toku, wygasa po 12 h) | — |
| `kaczy.health.v1` | `lib/health/store.ts` (kroki i tętno, APK; `sensitive`: też poza raportem diagnostycznym) | — |
| `kaczy.uiDensity.v1` | `lib/appearanceCode.ts`, `lib/uiDensity.ts` | tak |
| `kaczy.vault.attempts.v1` | `lib/privateNotes.ts` | — |
| `kaczy.vault.foreignAttempts.v1` | `lib/privateNotes.ts` (K4: próby hasła drugiego skarbca, wrażliwe) | — |
| `kaczy.vault.autolock.v1` | `lib/storage/names.ts`, `lib/vaultAutoLock.ts` | tak |
| `kaczy.vault.hiddenLock.v1` | `lib/storage/names.ts`, `lib/vaultAutoLock.ts` | tak |
| `kaczy.vault.pin.v1` | `lib/vaultPin.ts` (od K8 opcjonalne `vid`) | — |
| `kaczy.vault.pin.prev.v1` | `lib/vaultPin.ts` (K1: poprzednie nagłówki skarbca, wrażliwe) | — |
| `kaczy.vault.retired.v1` | `lib/privateNotes.ts` (K2: kopia lokalna łańcucha wycofanych kluczy, wrażliwe) | — |
| `kaczy.vault.orphanBlobs.v1` | `lib/vaultBlobGc.ts`, `lib/vaultBlobRefs.ts` (K6.2: bloby plików skarbca bez wpisu w manifeście → data wykrycia, wrażliwe) | — |
| `kaczy.vault.seen.v1` | `lib/private/traces.ts` (identyfikatory notatek prywatnych, także usuniętych; bez treści, wrażliwe) | — |
| `kaczy.vault.recoveryCheck.v1` | `lib/storage/names.ts`, `lib/vaultRecoveryCheck.ts` | tak |
| `kaczy.viewMemory.v1:` | `lib/viewMemory.ts` | — |
| `kaczy.viewPrefs.v1` | `lib/storage/names.ts`, `lib/viewPrefs.ts` | tak |
| `kaczy.voice.pending.v1` | `lib/voicePendingMark.ts` (są fragmenty przerwanego nagrania) | — |
| `kaczy.voice.liveText.v1` | `lib/liveTranscript.ts` | — |
| `kaczy.weekNudgeAt` | `hooks/useDailyWeeklyNudges.tsx` | — |
| `kaczy.weekSnoozeUntil` | `hooks/useDailyWeeklyNudges.tsx` | — |
| `kaczy.yjs.migrated.v1.${dbName}` | `lib/yjsStore.ts` | — |

## D0.4: istniejące migracje

| Migracja | Wyzwalacz | Znacznik | Idempotentna | Od kiedy | Usunąć? |
|---|---|---|---|---|---|
| `localStorage` → IndexedDB notatek (`loadAll` w `src/lib/notesStore.ts`) | Migracja Yjs woła `loadAll` | `kaczy.idb.migrated.v1` | Tak; stary klucz kasowany dopiero po sprawdzeniu zapisu | 2026-09-22 | Po 2027-11 (MG-1); źródło sprzed Yjs |
| Notatki z dawnego IndexedDB do Yjs (`migrateFromLegacyIfNeeded`, `src/lib/yjs/migrations.ts`) | `yjsStore.ready()`, blokada jednej karty | `kaczy.yjs.migrated.v1.<baza>`; pomija, gdy dokument ma dane | Tak | 2026-10 (wydzielona do pliku 2026-11-23) | Razem z poprzednią |
| Obrazy `kaczy.images.v1`/`v2:*` → `imageStore`, FNV → SHA-256 (`migrateImagesToStore`) | Jak wyżej | Brak — obecność starych kluczy; kasowane po przeniesieniu | Tak | 2026-10 | Razem z poprzednią |
| Historia wersji z `kaczy-notes-versions` do IndexedDB (`load` w `src/lib/versionsStore.ts`) | Pierwsze wczytanie historii | Brak — stary klucz kasowany po zapisie | Tak (scalanie po `id`) | 2026-09-28 | Po 2027-10 |
| Grafik z `kaczy:shifts` do map `shift*` (`migrateFromLocalStorage`, `src/lib/shifts/store.ts`) | `yjsStore.ready()` | Mapa `shiftMigrations` (id urządzenia); stary klucz zostaje jako kopia | Tak | 2026-10-09 | Po 2027-10; potem też usunąć `kaczy:shifts` |
| `migrate()` w `src/lib/shifts/model.ts` | Każdy odczyt Grafiku i stary zapis | Brak — to normalizacja, nie jednorazowa migracja | Tak | 2026-10-09 | Nie — pełni rolę `clean*` |
| Praca z `kaczy.study.v1` do map `study*` (`migrateFromLocalStorage`, `src/lib/study/data.ts`) | `studyReady()` | Mapa `studyMigrations`; stary klucz zostaje | Tak | 2026-10-15 | Nie — kopia JSON nadal niesie `kaczy.study.v1` (`dumpFromLegacy`); dopiero po D5.2 |
| Listy z karty budowy do `studySiteItems` (`migrateCardLists`, `src/lib/study/yStudy.ts`) | Zapis karty i scalanie kopii | Wpis `meta` na budowę i rodzaj w `studySiteItems` | Tak | 2026-10 | Nie, dopóki kopie mogą mieć stare karty |
| Cenniki z `kaczy.study.pricing.v1`/`prices.v1` do Yjs (`importLegacyPricing`, `src/lib/study/pricingStore.ts`) | Start po `yjsStore.ready()` i przywrócenie kopii | Brak — stare klucze kasowane | Tak (id z treści) | 2026-11-13 | Nie — kopie zapisują te klucze w ustawieniach |
| Szyfrogramy skarbca v1 → v2 (`migrateToV2`, `src/lib/privateNotes.ts`) | Odblokowanie skarbca, gdy `writeFormatAllowed` | Prefiks `v1.`/`v2.` szyfrogramu; zapis CAS | Tak | 2026-11 (przegląd V-3) | Nie — czytnik v1 musi zostać na zawsze dla starych kopii |
| Rejestr migracji dokumentu (`src/lib/migrations/`) | `startDocMigrations` | Mapa `docMigrations` | Wymagane przez zasady | 2026-11-19 | — (dziś pusty) |

Trzy migracje „na urządzenie” opisuje też `LOCAL_MIGRATIONS` w `src/lib/migrations/registry.ts`. Sprzątanie (D7.3) dopiero po 12 miesiącach i tylko tam, gdzie kolumna „Usunąć?” nie mówi „nie”.

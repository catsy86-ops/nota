import type { SecurityEventKind } from "@/lib/diagnostics";

/** S6.3: zdarzenia bezpieczeństwa z tego urządzenia, nazwane tym, co widzi użytkownik. Nic nie wychodzi z urządzenia. */
export const SECURITY_KIND_TEXT: Record<SecurityEventKind, string> = {
  "csp-violation": "Przeglądarka zablokowała niedozwolony kod lub zasób",
  "vault-unlock-failed": "Nieudane odblokowanie skarbca",
  "vault-recovery-failed": "Nieudane użycie kodu awaryjnego skarbca",
  "vault-throttled": "Skarbiec wstrzymał próby po serii błędnych haseł",
  "vault-meta-rejected": "Odrzucone podejrzane dane skarbca",
  "vault-retired-rejected": "Odrzucony wpis starych kluczy skarbca",
  "vault-late-write-recovered": "Notatka prywatna odczytana starym hasłem",
  "vault-blobs-restored": "Uzupełniono listę plików notatki prywatnej",
  "vault-lost-edits": "Blokada skarbca po zmianie hasła na innym urządzeniu — przepadły niezapisane zmiany",
  "vault-header-repaired": "Naprawiono uszkodzony nagłówek skarbca",
  "rejected-peer-blob": "Odrzucony plik od innego urządzenia",
  "rejected-share-link": "Odrzucony link udostępnienia",
  "rejected-import": "Odrzucony plik importu",
  "rejected-sync-file": "Odrzucony plik synchronizacji",
  "relay-rollback": "Przekaźnik oddał starszy stan niż wcześniej",
  "relay-reset-loop": "Przekaźnik wielokrotnie zaczynał pokój od nowa",
  "relay-split": "Urządzenia widzą na przekaźniku różne stany",
  "peer-limit": "Inne urządzenie przekroczyło limit danych",
  "doc-format-claim": "Dane z nowszej wersji aplikacji",
};

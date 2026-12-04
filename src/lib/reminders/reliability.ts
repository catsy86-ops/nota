/**
 * A2 planu powiadomień: co może zatrzymać alarm przy zamkniętej aplikacji. Czyste funkcje — stan z telefonu
 * czyta `reliabilityNative.ts` (tylko w powłoce).
 */

export interface ReliabilityStatus {
  /** Powiadomienia aplikacji włączone w systemie. */
  notifications: boolean;
  /** Dokładne alarmy dozwolone (Android 12 może je cofnąć). */
  exact: boolean;
  /** Aplikacja zwolniona z optymalizacji baterii; `null` — nie wiadomo (APK bez wtyczki Java), bez wiersza. */
  battery: boolean | null;
  /** `Build.MANUFACTURER`, np. „Xiaomi”. */
  manufacturer: string;
}

export type ReliabilityTarget = "notifications" | "exact" | "battery" | "app";

export interface ReliabilityCheck {
  id: Exclude<ReliabilityTarget, "app">;
  label: string;
  ok: boolean;
  /** Co się dzieje, gdy nie jest w porządku, i co zrobić. */
  hint: string;
  action: string;
}

export function reliabilityChecks(s: ReliabilityStatus): ReliabilityCheck[] {
  return [
    {
      id: "notifications", label: "Powiadomienia", ok: s.notifications,
      hint: s.notifications ? "Telefon pokazuje powiadomienia NOTKI." : "Powiadomienia NOTKI są wyłączone w telefonie — alarmy przychodzą bez śladu.",
      action: "Włącz powiadomienia",
    },
    {
      id: "exact", label: "Dokładne alarmy", ok: s.exact,
      hint: s.exact ? "Przypomnienia przychodzą co do minuty." : "Bez tej zgody przypomnienia mogą spóźnić się o kilka minut.",
      action: "Zezwól na alarmy",
    },
    ...(s.battery === null ? [] : [{
      id: "battery" as const, label: "Oszczędzanie baterii", ok: s.battery,
      hint: s.battery ? "Telefon nie usypia NOTKI." : "Telefon może uśpić NOTKI i wstrzymać alarmy, zwłaszcza w nocy.",
      action: "Wyłącz oszczędzanie",
    }]),
  ];
}

const VENDORS: { re: RegExp; name: string; hint: string }[] = [
  { re: /xiaomi|redmi|poco/i, name: "Xiaomi", hint: "Ustawienia aplikacji → Autostart: włącz. Oszczędzanie baterii: „Bez ograniczeń”." },
  { re: /samsung/i, name: "Samsung", hint: "Ustawienia → Bateria → Limity użycia w tle: NOTKI nie może być w „Aplikacjach uśpionych” ani „Głęboko uśpionych”." },
  { re: /huawei|honor/i, name: "Huawei", hint: "Ustawienia → Bateria → Uruchamianie aplikacji → NOTKI: „Zarządzaj ręcznie” i włącz wszystkie trzy przełączniki." },
  { re: /oppo|realme|oneplus/i, name: "OPPO / realme / OnePlus", hint: "Ustawienia aplikacji → Zużycie baterii: zezwól na działanie w tle i autostart." },
  { re: /vivo/i, name: "vivo", hint: "Ustawienia → Bateria → Zużycie w tle: zezwól NOTKI na wysokie zużycie w tle i autostart." },
];

/** Dodatkowe ustawienie producenta, które zatrzymuje alarmy mimo zwolnienia z oszczędzania baterii; `null` — brak znanego. */
export function vendorHint(manufacturer: string): { name: string; hint: string } | null {
  const v = VENDORS.find((x) => x.re.test(manufacturer));
  return v ? { name: v.name, hint: v.hint } : null;
}

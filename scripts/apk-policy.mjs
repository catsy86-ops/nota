/**
 * Krok 29: co wolno gotowemu APK. Sprawdzamy scalony manifest z samego pliku, bo wtyczka po aktualizacji może dołożyć
 * uprawnienie albo komponent, którego nie widać w naszym `AndroidManifest.xml`. Zmiana listy = świadoma decyzja.
 */
export const APP_ID = "pl.kaczy.notki";
/** SHA-256 certyfikatu wydań (jawny). Inny certyfikat = telefon nie przyjmie aktualizacji. */
export const CERT_SHA256 = "b65fbe2c3e372b19aae74bd2e4ff12d780812ca4900186057e89dd9fa087983b";

export const PERMISSIONS = [
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.CAMERA",
  "android.permission.INTERNET",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.RECEIVE_BOOT_COMPLETED",
  "android.permission.RECORD_AUDIO",
  "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
  "android.permission.SCHEDULE_EXACT_ALARM",
  "android.permission.USE_EXACT_ALARM",
  "android.permission.WAKE_LOCK",
  "android.permission.health.READ_HEART_RATE",
  "android.permission.health.READ_STEPS",
  "pl.kaczy.notki.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
];

/** Wersja do Google Play: bez uprawnień, które sklep ogranicza (`android/app/src/store/AndroidManifest.xml`). */
const NOT_IN_STORE = ["USE_EXACT_ALARM", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", "health.READ_HEART_RATE", "health.READ_STEPS"].map((n) => `android.permission.${n}`);
export const STORE_PERMISSIONS = PERMISSIONS.filter((p) => !NOT_IN_STORE.includes(p));

/** Komponenty dostępne dla innych aplikacji. */
export const EXPORTED = [
  "androidx.health.platform.client.impl.sdkservice.HealthDataSdkService",
  "androidx.profileinstaller.ProfileInstallReceiver",
  "app.capgo.plugin.health.PermissionsRationaleActivity",
  "app.capgo.plugin.health.ViewPermissionUsageActivity",
  "pl.kaczy.notki.MainActivity",
];

/** W wersji do sklepu nie ma wtyczki Health Connect ani jej ekranów. */
export const STORE_EXPORTED = EXPORTED.filter((n) => !/health/.test(n));

const COMPONENTS = new Set(["activity", "activity-alias", "service", "receiver", "provider"]);

/** Wynik `aapt2 dump xmltree` → elementy z atrybutami. */
export function parseTree(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const el = /^\s*E: ([\w-]+)/.exec(line);
    if (el) { out.push({ tag: el[1], attrs: {} }); continue; }
    const at = /^\s*A: (?:http:\/\/schemas\.android\.com\/apk\/res\/android:)?([\w-]+)(?:\(0x[0-9a-f]+\))?=(?:"((?:[^"\\]|\\.)*)"|(\S+))/.exec(line);
    if (at && out.length) out.at(-1).attrs[at[1]] = at[2] ?? at[3];
  }
  return out;
}

/** Lista niezgodności; pusta = plik jest taki, jak miał być. `store` = wersja do Google Play. */
export function manifestIssues(text, store = false) {
  const els = parseTree(text);
  const app = els.find((e) => e.tag === "application");
  const manifest = els.find((e) => e.tag === "manifest");
  // Zmiana formatu narzędzia dałaby pustą listę i zielony wynik.
  if (!app || !manifest) return ["nie udało się odczytać manifestu"];
  const issues = [];
  if (manifest.attrs.package !== APP_ID) issues.push(`inny identyfikator aplikacji: ${manifest.attrs.package}`);
  if (app.attrs.allowBackup !== "false") issues.push("kopia systemowa Androida nie jest wyłączona (allowBackup)");
  for (const flag of ["debuggable", "testOnly", "usesCleartextTraffic"]) if (app.attrs[flag] === "true") issues.push(`włączone ${flag}`);
  const compare = (what, got, want) => {
    for (const n of got) if (!want.includes(n)) issues.push(`nowe ${what}: ${n}`);
    for (const n of want) if (!got.includes(n)) issues.push(`brakuje: ${what} ${n}`);
  };
  compare("uprawnienie", [...new Set(els.filter((e) => /^uses-permission/.test(e.tag)).map((e) => e.attrs.name))], store ? STORE_PERMISSIONS : PERMISSIONS);
  // Limit wersji zostawiony z manifestu głównego odebrałby dokładne alarmy na Androidzie 13 i nowszym.
  if (store && els.some((e) => e.attrs.name === "android.permission.SCHEDULE_EXACT_ALARM" && e.attrs.maxSdkVersion)) issues.push("SCHEDULE_EXACT_ALARM ma limit wersji Androida (maxSdkVersion)");
  const open = els.filter((e) => COMPONENTS.has(e.tag) && e.attrs.exported === "true");
  compare("otwarty komponent", open.map((e) => e.attrs.name), store ? STORE_EXPORTED : EXPORTED);
  return issues;
}

/** Wynik `apksigner verify --print-certs` → odciski certyfikatów podpisujących. */
export const certDigests = (text) => [...text.matchAll(/certificate SHA-256 digest: ([0-9a-f]{64})/gi)].map((m) => m[1].toLowerCase());

/** Wynik `keytool -printcert -jarfile` → odciski certyfikatów, zapisane jak w `certDigests`. */
export const bundleCerts = (text) => [...new Set([...text.matchAll(/SHA256: ((?:[0-9A-F]{2}:){31}[0-9A-F]{2})/g)].map((m) => m[1].replaceAll(":", "").toLowerCase()))];

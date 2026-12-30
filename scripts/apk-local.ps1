<#
.SYNOPSIS
  Buduje podpisany APK NOTKI na tym komputerze (plan APK 2.4, docs/plan-apk-2026-12-04.md).

.DESCRIPTION
  Hasła czyta z klawiatury (Read-Host -AsSecureString) i trzyma tylko w zmiennych tego procesu — nie zapisuje ich
  w pliku ani w historii. Dostaje je tylko apksigner: npm i Gradle uruchamiają kod z paczek, więc budują APK bez podpisu.
  Numer wersji (versionCode) to czas ostatniego commita w minutach — tak samo
  liczy .github/workflows/android.yml. Nazwa wersji to krótki hash (z dopiskiem „-zmiany”, gdy drzewo nie jest czyste).
  Wynik: dist-apk\notki-<numer>-<hash>.apk i spis bibliotek (.sbom.json). Na końcu scripts\check-apk.mjs sprawdza uprawnienia
  i certyfikat: przy każdej wersji ma być ten sam, inaczej telefon nie przyjmie aktualizacji.

  Zamiast pytania o hasło można ustawić NOTKI_KEYSTORE_PASSWORD (i NOTKI_KEY_PASSWORD) przed uruchomieniem. Skrypt
  czyści zmienne swojego procesu; ustawione w Twojej sesji PowerShella usuń potem sam (Remove-Item Env:NOTKI_*).

  Z opcją -Store powstaje wersja do Google Play: dist-apk\notki-sklep-<numer>-<hash>.aab (plik do wysłania) i .apk z tą samą
  zawartością (do sprawdzenia na telefonie). Nie pyta GitHuba o nowe wersje i nie ma uprawnień, które sklep ogranicza.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\apk-local.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\apk-local.ps1 -Store
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\apk-local.ps1 -Keystore D:\klucze\notki.jks -SkipWebBuild
#>
param(
  [string]$Keystore = (Join-Path $env:USERPROFILE ".notki\notki.jks"),
  [string]$Alias = "notki",
  # Pomija `npm run build:android` (strona i `cap sync` już zrobione).
  [switch]$SkipWebBuild,
  # Wersja do Google Play (AAB i APK).
  [switch]$Store
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

function ConvertTo-Plain([Security.SecureString]$s) {
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

if (-not (Test-Path $Keystore)) {
  throw "Nie ma klucza podpisu: $Keystore. Utwórz go (plan APK 2.1): keytool -genkeypair -v -keystore `"$Keystore`" -alias $Alias -keyalg RSA -keysize 4096 -validity 10000"
}

Push-Location $root
try {
  $seconds = git log -1 --format=%ct
  if ($LASTEXITCODE -or -not $seconds) { throw "Nie udało się odczytać czasu ostatniego commita (git log)." }
  # Floor, bo rzutowanie na [int] zaokrągla, a GitHub (bash) obcina — numery różniłyby się o 1.
  $code = [int][Math]::Floor([long]$seconds / 60)
  $name = (git rev-parse --short HEAD).Trim()
  if (git status --porcelain) { $name = "$name-zmiany" }

  $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
  $tools = Get-ChildItem (Join-Path $sdk "build-tools") -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^[0-9.]+$' } | Sort-Object { [version]$_.Name } | Select-Object -Last 1
  if (-not $tools) { throw "Brak build-tools w $sdk — bez nich nie da się podpisać APK." }

  $ksPw = $env:NOTKI_KEYSTORE_PASSWORD
  if (-not $ksPw) { $ksPw = ConvertTo-Plain (Read-Host "Hasło magazynu kluczy" -AsSecureString) }
  $keyPw = $env:NOTKI_KEY_PASSWORD
  if (-not $keyPw) { $keyPw = ConvertTo-Plain (Read-Host "Hasło klucza (Enter = to samo)" -AsSecureString) }
  if (-not $keyPw) { $keyPw = $ksPw }
  # Hasła wracają do środowiska dopiero na czas podpisu.
  Remove-Item Env:NOTKI_KEYSTORE_PASSWORD, Env:NOTKI_KEY_PASSWORD, Env:NOTKI_KEYSTORE_FILE -ErrorAction SilentlyContinue
  if ($Store) { $env:NOTKI_STORE = "1" } else { Remove-Item Env:NOTKI_STORE -ErrorAction SilentlyContinue }
  $env:NOTKI_VERSION_CODE = "$code"
  $env:NOTKI_VERSION_NAME = $name
  # Antywirus skanujący HTTPS psuje certyfikaty Gradle'a (PKIX) — magazyn zaufania Windows (plan APK §0a).
  if (-not $env:JAVA_TOOL_OPTIONS) { $env:JAVA_TOOL_OPTIONS = "-Djavax.net.ssl.trustStoreType=Windows-ROOT" }

  if (-not $SkipWebBuild) {
    npm run build:android
    if ($LASTEXITCODE) { throw "npm run build:android zakończył się kodem $LASTEXITCODE" }
  }
  $kind = if ($Store) { "sklep" } else { "plik" }
  if (-not (Select-String -Path "android\app\src\main\assets\public\index.html" -Pattern "name=`"notki-wydanie`" content=`"$kind`"" -SimpleMatch -Quiet)) {
    throw "Strona w android\ jest zbudowana dla innego wydania. Uruchom skrypt bez -SkipWebBuild."
  }
  $tasks = if ($Store) { "assembleRelease bundleRelease" } else { "assembleRelease" }
  Push-Location android
  try {
    # Pełny wynik Gradle'a także do pliku — przy błędzie przyczyna jest wyżej niż ostatnie linie konsoli.
    # --no-daemon: demon dziedziczyłby potok Tee-Object i skrypt czekałby bez końca.
    $log = Join-Path $env:TEMP "notki-apk-gradle.log"
    cmd /c ".\gradlew.bat $tasks --no-daemon --console=plain 2>&1" | Tee-Object -FilePath $log
    if ($LASTEXITCODE) { throw "gradlew $tasks zakończył się kodem $LASTEXITCODE (pełny wynik: $log)" }
  } finally { Pop-Location }

  $apk = "android\app\build\outputs\apk\release\app-release-unsigned.apk"
  if (-not (Test-Path $apk)) { throw "Nie powstał $apk." }
  New-Item -ItemType Directory -Force dist-apk | Out-Null
  $prefix = if ($Store) { "notki-sklep" } else { "notki" }
  $out = "dist-apk\$prefix-$code-$name.apk"
  $work = Join-Path $env:TEMP "notki-podpis.apk"
  & (Join-Path $tools.FullName "zipalign.exe") -P 16 -f 4 $apk $work
  if ($LASTEXITCODE) { throw "zipalign zakończył się kodem $LASTEXITCODE" }
  $env:NOTKI_KEYSTORE_PASSWORD = $ksPw
  $env:NOTKI_KEY_PASSWORD = $keyPw
  try {
    java -jar (Join-Path $tools.FullName "lib\apksigner.jar") sign --ks (Resolve-Path $Keystore).Path --ks-key-alias $Alias --ks-pass env:NOTKI_KEYSTORE_PASSWORD --key-pass env:NOTKI_KEY_PASSWORD $work
    if ($LASTEXITCODE) { throw "Podpis się nie udał — sprawdź hasło i alias klucza." }
    if ($Store) {
      # AAB podpisuje jarsigner: apksigner przyjmuje tylko APK.
      $aabWork = Join-Path $env:TEMP "notki-podpis.aab"
      Copy-Item "android\app\build\outputs\bundle\release\app-release.aab" $aabWork -Force
      jarsigner -sigalg SHA256withRSA -digestalg SHA-256 -keystore (Resolve-Path $Keystore).Path -storepass:env NOTKI_KEYSTORE_PASSWORD -keypass:env NOTKI_KEY_PASSWORD $aabWork $Alias | Out-Null
      if ($LASTEXITCODE) { throw "Podpis AAB się nie udał." }
    }
  } finally { Remove-Item Env:NOTKI_KEYSTORE_PASSWORD, Env:NOTKI_KEY_PASSWORD -ErrorAction SilentlyContinue }

  # Uprawnienia, podpis i certyfikat. Plik trafia do dist-apk dopiero po kontroli.
  if ($Store) { node scripts\check-apk.mjs $work --signed --store } else { node scripts\check-apk.mjs $work --signed }
  if ($LASTEXITCODE) { throw "APK nie przeszedł kontroli — nie instaluj go." }
  if ($Store) {
    # Manifest AAB jest ten sam co w APK sprawdzonym wyżej (jedno uruchomienie Gradle'a), więc tu tylko podpis i certyfikat.
    node scripts\check-apk.mjs $aabWork --bundle
    if ($LASTEXITCODE) { throw "AAB nie przeszedł kontroli — nie wysyłaj go." }
    Move-Item $aabWork ($out -replace '\.apk$', '.aab') -Force
  }
  Move-Item $work $out -Force
  node scripts\sbom.mjs ($out -replace '\.apk$', '.sbom.json')
  if ($LASTEXITCODE) { Write-Warning "Spis bibliotek nie powstał (APK jest w porządku)." }
  Write-Host "Gotowe: $out (versionCode $code, versionName $name)"
  if ($Store) { Write-Host "Do Google Play: $($out -replace '\.apk$', '.aab')" }
} finally {
  Remove-Item (Join-Path $env:TEMP "notki-podpis.apk"), (Join-Path $env:TEMP "notki-podpis.aab"), Env:NOTKI_VERSION_CODE, Env:NOTKI_VERSION_NAME, Env:NOTKI_STORE -ErrorAction SilentlyContinue
  # Wersja do sklepu buduje się bez wtyczki Health Connect: lista wtyczek w android\ wraca do zwykłej.
  if ($Store) { npx cap update android | Out-Null; if ($LASTEXITCODE) { Write-Warning "Uruchom: npx cap update android" } }
  Pop-Location
}

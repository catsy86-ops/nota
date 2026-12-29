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

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\apk-local.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\apk-local.ps1 -Keystore D:\klucze\notki.jks -SkipWebBuild
#>
param(
  [string]$Keystore = (Join-Path $env:USERPROFILE ".notki\notki.jks"),
  [string]$Alias = "notki",
  # Pomija `npm run build:android` (strona i `cap sync` już zrobione).
  [switch]$SkipWebBuild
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
  $env:NOTKI_VERSION_CODE = "$code"
  $env:NOTKI_VERSION_NAME = $name
  # Antywirus skanujący HTTPS psuje certyfikaty Gradle'a (PKIX) — magazyn zaufania Windows (plan APK §0a).
  if (-not $env:JAVA_TOOL_OPTIONS) { $env:JAVA_TOOL_OPTIONS = "-Djavax.net.ssl.trustStoreType=Windows-ROOT" }

  if (-not $SkipWebBuild) {
    npm run build:android
    if ($LASTEXITCODE) { throw "npm run build:android zakończył się kodem $LASTEXITCODE" }
  }
  Push-Location android
  try {
    # Pełny wynik Gradle'a także do pliku — przy błędzie przyczyna jest wyżej niż ostatnie linie konsoli.
    # --no-daemon: demon dziedziczyłby potok Tee-Object i skrypt czekałby bez końca.
    $log = Join-Path $env:TEMP "notki-apk-gradle.log"
    cmd /c ".\gradlew.bat assembleRelease --no-daemon --console=plain 2>&1" | Tee-Object -FilePath $log
    if ($LASTEXITCODE) { throw "gradlew assembleRelease zakończył się kodem $LASTEXITCODE (pełny wynik: $log)" }
  } finally { Pop-Location }

  $apk = "android\app\build\outputs\apk\release\app-release-unsigned.apk"
  if (-not (Test-Path $apk)) { throw "Nie powstał $apk." }
  New-Item -ItemType Directory -Force dist-apk | Out-Null
  $out = "dist-apk\notki-$code-$name.apk"
  $work = Join-Path $env:TEMP "notki-podpis.apk"
  & (Join-Path $tools.FullName "zipalign.exe") -P 16 -f 4 $apk $work
  if ($LASTEXITCODE) { throw "zipalign zakończył się kodem $LASTEXITCODE" }
  $env:NOTKI_KEYSTORE_PASSWORD = $ksPw
  $env:NOTKI_KEY_PASSWORD = $keyPw
  try {
    java -jar (Join-Path $tools.FullName "lib\apksigner.jar") sign --ks (Resolve-Path $Keystore).Path --ks-key-alias $Alias --ks-pass env:NOTKI_KEYSTORE_PASSWORD --key-pass env:NOTKI_KEY_PASSWORD $work
    if ($LASTEXITCODE) { throw "Podpis się nie udał — sprawdź hasło i alias klucza." }
  } finally { Remove-Item Env:NOTKI_KEYSTORE_PASSWORD, Env:NOTKI_KEY_PASSWORD -ErrorAction SilentlyContinue }

  # Uprawnienia, podpis i certyfikat. Plik trafia do dist-apk dopiero po kontroli.
  node scripts\check-apk.mjs $work --signed
  if ($LASTEXITCODE) { throw "APK nie przeszedł kontroli — nie instaluj go." }
  Move-Item $work $out -Force
  node scripts\sbom.mjs ($out -replace '\.apk$', '.sbom.json')
  if ($LASTEXITCODE) { Write-Warning "Spis bibliotek nie powstał (APK jest w porządku)." }
  Write-Host "Gotowe: $out (versionCode $code, versionName $name)"
} finally {
  Remove-Item (Join-Path $env:TEMP "notki-podpis.apk"), Env:NOTKI_VERSION_CODE, Env:NOTKI_VERSION_NAME -ErrorAction SilentlyContinue
  Pop-Location
}

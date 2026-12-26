<#
.SYNOPSIS
  Buduje podpisany APK NOTKI na tym komputerze (plan APK 2.4, docs/plan-apk-2026-12-04.md).

.DESCRIPTION
  Hasła czyta z klawiatury (Read-Host -AsSecureString) i trzyma tylko w zmiennych tego procesu — nie zapisuje ich
  w pliku ani w historii. Numer wersji (versionCode) to czas ostatniego commita w minutach — tak samo
  liczy .github/workflows/android.yml. Nazwa wersji to krótki hash (z dopiskiem „-zmiany”, gdy drzewo nie jest czyste).
  Wynik: dist-apk\notki-<numer>-<hash>.apk i odcisk SHA-256 certyfikatu —
  przy każdej wersji ma być ten sam, inaczej telefon nie przyjmie aktualizacji.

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

  if (-not $env:NOTKI_KEYSTORE_PASSWORD) {
    $env:NOTKI_KEYSTORE_PASSWORD = ConvertTo-Plain (Read-Host "Hasło magazynu kluczy" -AsSecureString)
  }
  if (-not $env:NOTKI_KEY_PASSWORD) {
    $keyPw = ConvertTo-Plain (Read-Host "Hasło klucza (Enter = to samo)" -AsSecureString)
    $env:NOTKI_KEY_PASSWORD = if ($keyPw) { $keyPw } else { $env:NOTKI_KEYSTORE_PASSWORD }
  }
  $env:NOTKI_KEYSTORE_FILE = (Resolve-Path $Keystore).Path
  $env:NOTKI_KEY_ALIAS = $Alias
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

  $apk = "android\app\build\outputs\apk\release\app-release.apk"
  if (-not (Test-Path $apk)) { throw "Nie powstał $apk — sprawdź, czy klucz podpisu został użyty." }
  New-Item -ItemType Directory -Force dist-apk | Out-Null
  $out = "dist-apk\notki-$code-$name.apk"
  Copy-Item $apk $out -Force

  # Podpis i odcisk certyfikatu — porównaj z poprzednią wersją przed instalacją aktualizacji.
  $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android\Sdk" }
  $tools = Get-ChildItem (Join-Path $sdk "build-tools") -Directory -ErrorAction SilentlyContinue | Sort-Object { [version]($_.Name -replace '[^0-9.]', '') } | Select-Object -Last 1
  if ($tools) {
    $signer = Join-Path $tools.FullName "apksigner.bat"
    $certs = cmd /c "`"$signer`" verify --print-certs `"$out`""
    if ($LASTEXITCODE) { throw "apksigner: APK nie jest poprawnie podpisany." }
    $certs | Where-Object { $_ -match "SHA-256 digest" } | ForEach-Object { Write-Host "Certyfikat $_" }
  } else {
    Write-Warning "Brak build-tools w $sdk — pomijam sprawdzenie podpisu."
  }
  Write-Host "Gotowe: $out (versionCode $code, versionName $name)"
} finally {
  Remove-Item Env:NOTKI_KEYSTORE_PASSWORD, Env:NOTKI_KEY_PASSWORD, Env:NOTKI_KEYSTORE_FILE, Env:NOTKI_KEY_ALIAS, Env:NOTKI_VERSION_CODE, Env:NOTKI_VERSION_NAME -ErrorAction SilentlyContinue
  Pop-Location
}

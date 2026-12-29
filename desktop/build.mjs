import { build, Platform } from "electron-builder";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Instalator dla Windows z gotowego `dist/` (`npm run build:desktop`). Numer wersji ten sam co w aplikacji i na wydaniu GitHuba. */
const here = import.meta.dirname;
const version = /APP_VERSION = "(\d+\.\d+\.\d+)(?:\.\d+)?"/.exec(readFileSync(path.join(here, "../src/content/changelog.ts"), "utf8"))?.[1];
if (!version) throw new Error("Nie znaleziono APP_VERSION w src/content/changelog.ts");
if (!existsSync(path.join(here, "../dist/index.html"))) throw new Error("Brak dist/ — uruchom `npm run build:desktop` w katalogu głównym.");

await build({
  targets: Platform.WINDOWS.createTarget("nsis"),
  projectDir: here,
  publish: "never",
  config: {
    appId: "pl.kaczy.notki",
    productName: "NOTKI",
    extraMetadata: { version },
    directories: { output: "../dist-desktop" },
    // `sw*.js`: w tej powłoce nie ma service workera, bo pliki i tak są na dysku.
    files: ["main.mjs", "lib.mjs", "package.json", { from: "../dist", to: "web", filter: ["**/*", "!sw*.js", "!workbox-*.js"] }, { from: "..", to: ".", filter: ["vercel.json"] }],
    electronLanguages: ["pl", "en-US"],
    electronFuses: {
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      grantFileProtocolExtraPrivileges: false,
    },
    win: { icon: "../public/pwa-512.png" },
    // Stała nazwa, bo przycisk „Pobierz” prowadzi zawsze do najnowszego wydania. Dane zostają po odinstalowaniu.
    nsis: { oneClick: true, perMachine: false, artifactName: "notki-komputer.exe", language: "1045", shortcutName: "NOTKI", deleteAppDataOnUninstall: false, differentialPackage: false },
  },
});

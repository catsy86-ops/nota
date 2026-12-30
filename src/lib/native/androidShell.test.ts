import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (f: string) => readFileSync(`android/app/src/main/${f}`, "utf8");

// Bez któregokolwiek z tych wpisów „Zdjęcie” w APK po cichu otwiera wybór pliku zamiast aparatu.
it("APK widzi aparat telefonu i ma gdzie zapisać zdjęcie", () => {
  expect(read("AndroidManifest.xml")).toMatch(/<queries>\s*<intent>\s*<action android:name="android\.media\.action\.IMAGE_CAPTURE"/);
  expect(read("res/xml/file_paths.xml")).toContain('<external-files-path name="camera" path="Pictures/" />');
  const capacitor = readFileSync("node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/BridgeWebChromeClient.java", "utf8");
  expect(capacitor).toContain("getExternalFilesDir(Environment.DIRECTORY_PICTURES)");
});

// Wersja do Google Play: wtyczka spoza listy nie weszłaby do niej po cichu, a jej funkcje przestałyby działać.
it("lista wtyczek wersji do sklepu to wszystkie wtyczki poza Health Connect", () => {
  const gradle = readFileSync("android/capacitor.settings.gradle", "utf8");
  const all = [...gradle.matchAll(/node_modules\/(@[\w-]+\/[\w-]+)\/android'/g)].map((m) => m[1]);
  const store = /STORE_PLUGINS = \[([^\]]*)\]/.exec(readFileSync("capacitor.config.ts", "utf8"))?.[1].match(/@[\w/-]+/g);
  expect(all).toContain("@capgo/capacitor-health");
  expect(store).toEqual(all.filter((p) => p !== "@capgo/capacitor-health"));
});

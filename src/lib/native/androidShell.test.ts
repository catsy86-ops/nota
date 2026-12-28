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

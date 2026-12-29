// S1.1: service worker podlega tej samej CSP co strona (nagłówek "/(.*)"), więc `require-trusted-types-for 'script'`
// blokuje w nim `importScripts("sw-notifications.js", …)` i ładowanie fragmentów Workboxa, jeśli nie ma polityki.
// Workbox generuje sw.js bez miejsca na własny kod przed `importScripts`, dlatego po buildzie dopisujemy na początek
// politykę `default`: adresy skryptów tylko z własnego źródła (tyle i tak dopuszcza `script-src 'self'`), nic więcej.
// 2.7: ten sam krok udostępnia `public/sw-offline.js` listę precache i listę plików Pracy spoza precache.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const SW_TT_MARK = "/* S1.1 trusted-types */";
export const SW_TT_POLICY =
  `${SW_TT_MARK}self.trustedTypes&&self.trustedTypes.createPolicy("default",{createScriptURL:function(u){try{return new URL(u,self.location.href).origin===self.location.origin?u:null}catch(e){return null}}});\n`;

export function withPolicy(source) {
  return source.startsWith(SW_TT_MARK) ? source : SW_TT_POLICY + source;
}

/** Skróty treści paczek (`assets/*.js|css`) dla `public/sw-delta.js`: worker sprawdza nimi plik złożony z poprzedniej wersji. */
export function withDelta(source, digests) {
  return source.includes("__NOTKI_DELTA") ? source : `self.__NOTKI_DELTA=${JSON.stringify(digests)};\n${source}`;
}

/** PDF-y Pracy (z czcionkami) i Plany: bez nich na budowie nie ma protokołu ani planu. Każdy wzorzec musi coś znaleźć. */
export const WORK_FILES = [
  /^assets\/jspdf\.es\.min-/, /^assets\/pdfWriter-/, /^assets\/handoverPdf-/, /^assets\/reportPdf-/, /^assets\/jobPdf-/,
  /^assets\/PlansView-/, /^assets\/dxf\.worker-/, /^assets\/dxfClient-/, /^assets\/dxfImport-/, /^assets\/dxfHandlers-/, /^assets\/dxfDraw-/,
  /^assets\/planExport-/, /^assets\/pinJournal-/, /^assets\/detectClient-/, /^assets\/planDetect-/, /^assets\/planDetect\.worker-/,
  /^fonts\/protokol-.*\.ttf$/,
];

/** Dopisuje listy plików. `revisionOf` daje skrót treści plików, które nie mają go w nazwie (czcionki). Zmiana kształtu `sw.js` albo nazwy części ma przerwać build, a nie po cichu zepsuć „Gotowe”. */
export function withFileLists(source, distFiles, revisionOf = () => null) {
  if (source.includes("__NOTKI_FILES")) return source;
  const parts = source.split("precacheAndRoute([");
  if (parts.length !== 2) throw new Error(`sw-offline: precacheAndRoute([ występuje ${parts.length - 1} razy zamiast raz`);
  const missing = WORK_FILES.filter((re) => !distFiles.some((f) => re.test(f)));
  if (missing.length > 0) throw new Error(`sw-offline: brak plików Pracy w dist: ${missing.join(", ")}`);
  const work = distFiles.filter((f) => WORK_FILES.some((re) => re.test(f)) && !parts[1].includes(`url:"${f}"`)).sort()
    .map((url) => ({ url, revision: url.startsWith("assets/") ? null : revisionOf(url) }));
  return `self.__NOTKI_WORK=${JSON.stringify(work)};\n${parts[0]}precacheAndRoute(self.__NOTKI_FILES=[${parts[1]}`;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("sw-trusted-types.mjs")) {
  const file = resolve(process.argv[2] ?? "dist/sw.js");
  const dist = dirname(file);
  const list = ["assets", "fonts"].flatMap((d) => (existsSync(join(dist, d)) ? readdirSync(join(dist, d)).map((f) => `${d}/${f}`) : []));
  const revisionOf = (f) => createHash("sha256").update(readFileSync(join(dist, f))).digest("hex").slice(0, 16);
  const digests = Object.fromEntries(list.filter((f) => /^assets\/.+-[\w-]{8}\.(js|css)$/.test(f))
    .map((f) => [f, createHash("sha256").update(readFileSync(join(dist, f))).digest().subarray(0, 12).toString("base64")]));
  writeFileSync(file, withPolicy(withDelta(withFileLists(readFileSync(file, "utf8"), list, revisionOf), digests)));
  console.log(`sw-trusted-types: polityka i listy plików dopisane do ${file}`);
}

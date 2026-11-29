#!/usr/bin/env node
// E2.0 (plan-ksef-etap2.md §11): ręczny skrypt dymny na ŚRODOWISKU TESTOWYM KSeF. Nic nie zapisuje na dysku,
// nie wypisuje tokenu ani treści faktur; adres API jest stałą w kodzie (tylko test).
//
// Użycie:
//   KSEF_NIP=<NIP testowy> KSEF_TOKEN_FILE=<plik z tokenem> node ksef-server/scripts/smoke.mjs faktura.xml [faktura-wczoraj.xml]
// `faktura.xml` — FA(3) z aplikacji (Etap 1) z NIP-em sprzedawcy = KSEF_NIP; opcjonalnie drugi plik z `P_1` = wczoraj (punkt 5).
// Wynik: raport tekstowy do wklejenia w miejsca [TEST] w docs/plan-ksef-etap2.md.
import { createHash, createCipheriv, publicEncrypt, randomBytes, constants, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";

const API = "https://api-test.ksef.mf.gov.pl/v2";
const nip = process.env.KSEF_NIP;
const tokenFile = process.env.KSEF_TOKEN_FILE;
const files = process.argv.slice(2);
if (!/^\d{10}$/.test(nip ?? "") || !tokenFile || files.length === 0) {
  console.error("Ustaw KSEF_NIP (10 cyfr), KSEF_TOKEN_FILE i podaj plik faktury XML jako argument.");
  process.exit(2);
}
const ksefToken = readFileSync(tokenFile, "utf8").trim();
const note = (n, text) => console.log(`${n}. ${text}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (b) => Buffer.from(b).toString("base64");
const sha256b64 = (b) => createHash("sha256").update(b).digest("base64");
const oaep = (pem, data) => publicEncrypt({ key: pem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, data);
const tokenOf = (t) => (typeof t === "string" ? t : t?.token);

async function call(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    redirect: "error",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "X-Error-Format": "problem-details",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* nie JSON */ }
  return { status: res.status, type: res.headers.get("content-type"), json };
}

async function certFor(usage) {
  const r = await call("GET", "/security/public-key-certificates");
  const list = (r.json ?? []).filter((c) => c.usage?.includes(usage) && new Date(c.validTo) > new Date());
  list.sort((a, b) => new Date(b.validFrom) - new Date(a.validFrom));
  if (!list[0]) throw new Error(`brak certyfikatu ${usage}`);
  return new X509Certificate(Buffer.from(list[0].certificate, "base64")).publicKey.export({ type: "spki", format: "pem" });
}

async function authenticate() {
  const t0 = Date.now();
  const ch = await call("POST", "/auth/challenge");
  const enc = b64(oaep(await certFor("KsefTokenEncryption"), Buffer.from(`${ksefToken}|${ch.json.timestampMs}`)));
  const init = await call("POST", "/auth/ksef-token", { body: { challenge: ch.json.challenge, contextIdentifier: { type: "Nip", value: nip }, encryptedToken: enc } });
  if (init.status !== 202) throw new Error(`auth/ksef-token: HTTP ${init.status}`);
  const authToken = tokenOf(init.json.authenticationToken);
  for (let i = 0; i < 30; i++) {
    const s = await call("GET", `/auth/${init.json.referenceNumber}`, { token: authToken });
    const code = s.json?.status?.code;
    if (code === 200) break;
    if (code >= 400) throw new Error(`uwierzytelnienie: status ${code}`);
    await sleep(1000);
  }
  const red = await call("POST", "/auth/token/redeem", { token: authToken });
  if (red.status !== 200) throw new Error(`redeem: HTTP ${red.status}`);
  const mins = (Date.parse(red.json.accessToken.validUntil) - Date.now()) / 60000;
  note(1, `uwierzytelnienie OK w ${Date.now() - t0} ms; accessToken ważny ${mins.toFixed(0)} min; refreshToken do ${red.json.refreshToken?.validUntil}`);
  return tokenOf(red.json.accessToken);
}

async function openSession(access) {
  const key = randomBytes(32), iv = randomBytes(16);
  const r = await call("POST", "/sessions/online", {
    token: access,
    body: { formCode: { systemCode: "FA (3)", schemaVersion: "1-0E", value: "FA" }, encryption: { encryptedSymmetricKey: b64(oaep(await certFor("SymmetricKeyEncryption"), key)), initializationVector: b64(iv) } },
  });
  if (r.status !== 201) throw new Error(`otwarcie sesji: HTTP ${r.status} ${JSON.stringify(r.json)?.slice(0, 200)}`);
  return { ref: r.json.referenceNumber, key, iv };
}

async function send(access, s, xml) {
  const plain = Buffer.from(xml, "utf8");
  const c = createCipheriv("aes-256-cbc", s.key, s.iv);
  const enc = Buffer.concat([c.update(plain), c.final()]);
  const r = await call("POST", `/sessions/online/${s.ref}/invoices`, {
    token: access,
    body: { invoiceHash: sha256b64(plain), invoiceSize: plain.length, encryptedInvoiceHash: sha256b64(enc), encryptedInvoiceSize: enc.length, encryptedInvoiceContent: b64(enc), offlineMode: false },
  });
  if (r.status !== 202) throw new Error(`wysyłka: HTTP ${r.status} ${JSON.stringify(r.json)?.slice(0, 300)}`);
  return { ...r, plainLen: plain.length, encLen: enc.length };
}

async function waitStatus(access, sessionRef, invRef) {
  for (let i = 0; i < 40; i++) {
    const r = await call("GET", `/sessions/${sessionRef}/invoices/${invRef}`, { token: access });
    const code = r.json?.status?.code;
    if (code && code !== 100 && code !== 150) return r;
    await sleep(Math.min(1000 * 2 ** i, 15000));
  }
  throw new Error("status faktury nie ustalił się w czasie");
}

const brief = (r) => ({ http: r.status, code: r.json?.status?.code, desc: r.json?.status?.description, ksef: r.json?.ksefNumber, mode: r.json?.invoicingMode, ext: r.json?.status?.extensions });

try {
  const access = await authenticate();

  // 2. IV tylko przy otwarciu sesji (nie w treści szyfrogramu): jeśli KSeF przyjmie i odszyfruje, tak ma być.
  const xml1 = readFileSync(files[0], "utf8");
  const s1 = await openSession(access);
  const first = await send(access, s1, xml1);
  note(2, `wysyłka bez IV w treści: HTTP ${first.status}; ${first.plainLen} → ${first.encLen} B (samo dopełnienie = ${first.plainLen + (16 - (first.plainLen % 16))})`);
  const st1 = await waitStatus(access, s1.ref, first.json.referenceNumber);
  note(2, `status po wysyłce (200 = odszyfrowane poprawnie, 435 = IV w treści jest wymagane): ${JSON.stringify(brief(st1))}`);

  // 3. UPO przed zamknięciem sesji.
  const url = st1.json?.upoDownloadUrl;
  if (url) {
    const u = await fetch(url, { redirect: "error" });
    note(3, `UPO przed zamknięciem sesji: HTTP ${u.status}, ${(await u.arrayBuffer()).byteLength} B`);
  } else {
    note(3, "UPO przed zamknięciem sesji: brak upoDownloadUrl w statusie");
  }

  // 4. Ten sam plik drugi raz (nowa sesja) + lista faktur zamkniętej sesji.
  const close = await call("POST", `/sessions/online/${s1.ref}/close`, { token: access });
  note(4, `zamknięcie sesji 1: HTTP ${close.status}`);
  const s2 = await openSession(access);
  const dup = await send(access, s2, xml1);
  const st2 = await waitStatus(access, s2.ref, dup.json.referenceNumber);
  note(4, `duplikat: ${JSON.stringify(brief(st2))}`);
  const list = await call("GET", `/sessions/${s1.ref}/invoices`, { token: access });
  note(4, `lista faktur zamkniętej sesji 1: HTTP ${list.status}, pozycji: ${list.json?.invoices?.length ?? "?"}`);
  await call("POST", `/sessions/online/${s2.ref}/close`, { token: access });

  // 5. Faktura z P_1 = wczoraj (drugi plik, opcjonalnie).
  if (files[1]) {
    const s3 = await openSession(access);
    const old = await send(access, s3, readFileSync(files[1], "utf8"));
    const st3 = await waitStatus(access, s3.ref, old.json.referenceNumber);
    note(5, `P_1 wcześniejsze niż dziś: ${JSON.stringify(brief(st3))}`);
    await call("POST", `/sessions/online/${s3.ref}/close`, { token: access });
  } else note(5, "pominięte (brak drugiego pliku z P_1 = wczoraj)");

  // 6. Strefa dnia: uruchomić ręcznie tuż przed i tuż po północy czasu polskiego; tu tylko zapis zegara.
  note(6, `czas uruchomienia: ${new Date().toISOString()} (UTC), Warszawa: ${new Date().toLocaleString("pl-PL", { timeZone: "Europe/Warsaw" })}`);

  // 7. Faktury wzorcowe: osobne uruchomienie na każdą, porównanie statusów 200/450.
  note(7, "uruchom skrypt osobno dla każdej faktury wzorcowej (zwykła, korekta, zwolnienie, odwrotne obciążenie) i porównaj statusy");

  // 8. Kształt problem+json dla błędu 400.
  const bad = await call("POST", "/sessions/online", { token: access, body: { formCode: {} } });
  note(8, `błąd 400: HTTP ${bad.status}, content-type ${bad.type}, kształt: ${JSON.stringify(bad.json)?.slice(0, 300)}`);
} catch (e) {
  note("!", `przerwano: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
}

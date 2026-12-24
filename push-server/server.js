// Serwer powiadomień Web Push dla NOTKI. Aplikacja przysyła listę terminów na
// najbliższe dni (`PUT /schedule`), serwer o czasie wysyła powiadomienie — także
// gdy aplikacja jest zamknięta. Dane w jednym pliku JSON w DATA_DIR.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import webpush from "web-push";
import {
  bearerOf, cleanItems, cleanStore, cleanSubscription, clientIp, corsOrigin, createRateLimiter, deviceSubOf, deviceTokenHash,
  emptyStore, LIMITS, newDeviceToken, normalizeEndpoint, parseOrigins, payloadOf, subKey, tickStore, tokenOk,
} from "./core.js";

const PORT = Number(process.env.PORT) || 4455;
const DATA_DIR = process.env.DATA_DIR || "./data";
const SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@example.com";
const TICK_MS = 20_000;
// 200 terminów zaszyfrowanych (S3.1) to w najgorszym razie ok. 430 KB.
const MAX_BODY = 512 * 1024;

// ── Zabezpieczenia ────────────────────────────────────────────────────────────────────────────────────
// Bez nich każdy, kto zna adres serwera, mógłby zająć miejsca na subskrypcje, kasować cudze i wysyłać
// powiadomienia podpisane Twoim kluczem VAPID. Dlatego serwer nie startuje bez tokenu (`PUSH_TOKEN`).
const TOKEN = process.env.PUSH_TOKEN || "";
const ALLOW_NO_AUTH = process.env.ALLOW_NO_AUTH === "1";
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const ORIGINS = parseOrigins(process.env.ALLOWED_ORIGINS);
const envInt = (name, def) => { const n = Number(process.env[name]); return Number.isInteger(n) && n > 0 ? n : def; };

// S3.3, S3.4: w produkcji bez trybu prób i bez tworzenia kluczy VAPID. Istniejący `vapid.json` działa dalej: nowe klucze
// unieważniłyby powiadomienia na wszystkich telefonach.
if (process.env.NODE_ENV === "production") {
  const errors = [];
  if (ALLOW_NO_AUTH) errors.push("ALLOW_NO_AUTH=1 jest tylko do prób lokalnych");
  if ((!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) && !existsSync(join(DATA_DIR, "vapid.json"))) errors.push("ustaw VAPID_PUBLIC_KEY i VAPID_PRIVATE_KEY (npx web-push generate-vapid-keys)");
  if (errors.length) {
    console.error(`Konfiguracja: ${errors.join("; ")}.`);
    process.exit(1);
  }
}
if (!TOKEN && !ALLOW_NO_AUTH) {
  console.error("Brak PUSH_TOKEN. Ustaw długi losowy token (min. 24 znaki), np. `openssl rand -hex 24`, i wpisz go też w aplikacji.\n" +
    "Tylko do prób lokalnych: ALLOW_NO_AUTH=1 (bez uwierzytelniania, nie wystawiaj tak serwera do internetu).");
  process.exit(1);
}
if (TOKEN && TOKEN.length < 24) {
  console.error("PUSH_TOKEN jest za krótki — potrzeba co najmniej 24 znaków.");
  process.exit(1);
}
if (!TOKEN) console.warn("UWAGA: ALLOW_NO_AUTH=1 — serwer przyjmuje żądania bez uwierzytelniania.");
if (ORIGINS.length === 0) console.warn("ALLOWED_ORIGINS puste: przeglądarka nie pozwoli stronie z innej domeny połączyć się z serwerem. Wpisz adres aplikacji.");
if (ORIGINS.includes("*")) console.warn("UWAGA: ALLOWED_ORIGINS=* — każda strona może wywoływać serwer z przeglądarki (token nadal jest wymagany).");

// Limity w oknie 1 minuty (adres klienta) i 1 godziny (jedna subskrypcja).
const perIp = createRateLimiter({ windowMs: 60_000, max: envInt("RATE_IP_PER_MIN", 120) });
const authFails = createRateLimiter({ windowMs: 15 * 60_000, max: envInt("RATE_AUTH_FAILS", 10) });
const perSubSchedule = createRateLimiter({ windowMs: 3_600_000, max: envInt("RATE_SCHEDULE_PER_HOUR", 240) });
const perSubTest = createRateLimiter({ windowMs: 3_600_000, max: envInt("RATE_TEST_PER_HOUR", 5) });

// Dane i klucz prywatny VAPID tylko dla użytkownika serwera (0700 / 0600).
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
const STORE_FILE = join(DATA_DIR, "store.json");
const VAPID_FILE = join(DATA_DIR, "vapid.json");

function loadVapid() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  if (existsSync(VAPID_FILE)) {
    const keys = JSON.parse(readFileSync(VAPID_FILE, "utf8"));
    if (process.env.NODE_ENV === "production") console.warn("Klucze VAPID z pliku vapid.json. Przepisz je do VAPID_PUBLIC_KEY i VAPID_PRIVATE_KEY (te same, nie nowe).");
    if (typeof keys?.publicKey !== "string" || typeof keys?.privateKey !== "string") throw new Error(`${VAPID_FILE}: brak publicKey/privateKey`);
    return keys;
  }
  // Pierwszy start: klucze zostają w pliku — ich zmiana unieważnia subskrypcje na telefonach.
  const keys = webpush.generateVAPIDKeys();
  writeFileSync(VAPID_FILE, JSON.stringify(keys, null, 2), { mode: 0o600 });
  console.log("Wygenerowano klucze VAPID w", VAPID_FILE);
  return keys;
}

const vapid = loadVapid();
webpush.setVapidDetails(SUBJECT, vapid.publicKey, vapid.privateKey);

let store = emptyStore();
try {
  if (existsSync(STORE_FILE)) store = cleanStore(JSON.parse(readFileSync(STORE_FILE, "utf8")), Date.now());
} catch (e) {
  if (!(e instanceof SyntaxError)) {
    // Błąd dysku albo uprawnień: start z pustą listą nadpisałby subskrypcje przy pierwszym zapisie.
    console.error("Nie da się odczytać", STORE_FILE, e.code ?? e.name);
    process.exit(1);
  }
  const bad = `${STORE_FILE}.corrupt-${Date.now()}`;
  renameSync(STORE_FILE, bad);
  console.error("Uszkodzony plik subskrypcji zostaje jako", bad);
}

function save() {
  // Zapis przez plik tymczasowy — przerwany zapis nie zostawia uciętego JSON-a.
  const tmp = `${STORE_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(store), { mode: 0o600 });
  renameSync(tmp, STORE_FILE);
}

function cors(req, res) {
  const allow = corsOrigin(req.headers.origin, ORIGINS);
  if (allow) {
    res.setHeader("Access-Control-Allow-Origin", allow);
    if (allow !== "*") res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "600");
}

// Zdarzenia bezpieczeństwa: same liczby na minutę, bez adresów i tokenów.
const events = new Map();
const COUNTED = new Set([401, 403, 413, 429, 503]);
const countEvent = (name) => events.set(name, (events.get(name) ?? 0) + 1);
setInterval(() => {
  if (!events.size) return;
  console.log(`Ostatnia minuta: ${[...events].map(([k, n]) => `${k} × ${n}`).join(", ")}`);
  events.clear();
}, 60_000).unref();

function send(res, status, body, extra = {}) {
  if (COUNTED.has(status)) countEvent(`odmowa ${status}`);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...extra });
  res.end(JSON.stringify(body));
}

const tooMany = (res, retryAfterSec) => send(res, 429, { error: "rate-limited" }, { "Retry-After": String(retryAfterSec) });
const forbidden = (res) => send(res, 403, { error: "forbidden" });
const unauthorized = (res) => send(res, 401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });

/**
 * Token urządzenia sprawdzony przed wczytaniem treści (do 20 s) mógł w tym czasie przestać działać: wypisanie,
 * 410 z serwisu push, ponowna rejestracja albo równoległe przeniesienie na nowy adres. Po `readJson` — jeszcze raz.
 */
const deviceStillValid = (access) => access.kind !== "device" || store.subs[access.id]?.tokenHash === access.hash;

/** Połyka resztę zbyt dużego ciała (do `DRAIN_MAX`), żeby klient zdążył dostać 413; dalej — zrywa połączenie. */
const DRAIN_MAX = 1024 * 1024;
function drain(req, already = 0) {
  let n = already;
  req.on("data", (c) => { n += c.length; if (n > DRAIN_MAX) req.destroy(); });
  req.resume();
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers["content-length"]) > MAX_BODY) { drain(req); reject(new Error("too-large")); return; }
    let size = 0;
    let over = false;
    const chunks = [];
    req.on("data", (c) => {
      if (over) return;
      size += c.length;
      if (size > MAX_BODY) { over = true; chunks.length = 0; drain(req, size); reject(new Error("too-large")); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      if (over) return;
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* niżej */ }
      if (typeof body === "object" && body !== null && !Array.isArray(body)) resolve(body); else reject(new Error("bad-json"));
    });
    req.on("error", reject);
  });
}

/** Wysyłka jednej wiadomości: "gone" = telefon odwołał subskrypcję (404/410), "error" = inny błąd (bez ponawiania). */
async function sendOne(id, subscription, payload) {
  try {
    // Limit czasu: zawieszony serwis push nie może blokować pętli wysyłki ani gniazd.
    await webpush.sendNotification(subscription, payload, { TTL: 3600, urgency: "high", timeout: 10_000 });
    return "ok";
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { console.log("Subskrypcja wygasła:", id); return "gone"; }
    console.error("Błąd wysyłki", id, e.statusCode || "", e.message);
    return "error";
  }
}

let ticking = false;
async function tick() {
  if (ticking) return; // poprzedni obieg jeszcze trwa (wolna usługa push) — nie mnożymy wywołań
  ticking = true;
  try {
    if (await tickStore(store, Date.now(), sendOne)) save();
  } finally {
    ticking = false;
  }
}

/**
 * Dostęp żądania: `{ kind: "master" }` (`PUSH_TOKEN` albo tryb bez uwierzytelniania), `{ kind: "device", id }` (token
 * urządzenia jednej subskrypcji, S3.2) albo `null` — wtedy sama odpowiada (401, a po zbyt wielu błędnych próbach 429).
 * Token sprawdzamy PRZED limitem: limit dotyczy tylko błędnych prób, więc osoba za tym samym adresem (wspólne proxy,
 * sieć komórkowa) nie zablokuje właściciela serią złych tokenów. Brute force nie ma szans przy tokenie z 96+ bitami.
 */
function authorize(req, res, ip, now) {
  if (!TOKEN) return { kind: "master" };
  const bearer = bearerOf(req.headers.authorization);
  if (tokenOk(bearer, TOKEN)) return { kind: "master" };
  const id = deviceSubOf(store, bearer);
  if (id) return { kind: "device", id, hash: deviceTokenHash(bearer) };
  const state = authFails.check(ip, now);
  if (!state.ok) { tooMany(res, state.retryAfterSec); return false; }
  authFails.record(ip, now);
  send(res, 401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
  return null;
}

async function handle(req, res) {
  const now = Date.now();
  const ip = clientIp(req.socket.remoteAddress, req.headers["x-forwarded-for"], TRUST_PROXY);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  cors(req, res);
  const limit = perIp.hit(ip, now);
  if (!limit.ok) return tooMany(res, limit.retryAfterSec);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
  // `new URL` rzuca dla niektórych ścieżek (np. `//[`); bez tego jedno anonimowe żądanie ubijałoby proces.
  let path;
  try { path = new URL(req.url || "/", "http://x").pathname; } catch { return send(res, 400, { error: "bad-request" }); }
  try {
    if (req.method === "GET" && path === "/health") return send(res, 200, { ok: true });
    // Klucz publiczny VAPID jest jawny z założenia, ale za tokenem nie ujawniamy, że to serwer powiadomień.
    if (req.method === "GET" && path === "/vapid") {
      if (!authorize(req, res, ip, now)) return;
      // `enc: 1` — serwer przyjmuje terminy zaszyfrowane (S3.1); bez tego klient wysyła stary format.
      // `reg: 1` — serwer wydaje tokeny urządzeń (`POST /register`, S3.2); bez tego klient zostaje przy `PUSH_TOKEN`.
      return send(res, 200, { publicKey: vapid.publicKey, enc: 1, reg: 1 });
    }

    // S3.2: token urządzenia dla jednej subskrypcji. Tylko z `PUSH_TOKEN`; ponowna rejestracja unieważnia poprzedni.
    if (req.method === "POST" && path === "/register") {
      const access = authorize(req, res, ip, now);
      if (!access) return;
      if (access.kind !== "master") return forbidden(res);
      const body = await readJson(req);
      const subscription = cleanSubscription(body.subscription);
      if (!subscription) return send(res, 400, { error: "subscription" });
      const id = subKey(subscription.endpoint);
      const sub = perSubSchedule.hit(id, now);
      if (!sub.ok) return tooMany(res, sub.retryAfterSec);
      const prev = store.subs[id];
      if (!prev && Object.keys(store.subs).length >= LIMITS.subs) return send(res, 503, { error: "full" });
      const token = newDeviceToken();
      store.subs[id] = { subscription, items: prev?.items ?? [], updated: Date.now(), tokenHash: deviceTokenHash(token) };
      save();
      countEvent("rejestracja urządzenia");
      return send(res, 200, { token });
    }

    if (req.method === "PUT" && path === "/schedule") {
      const access = authorize(req, res, ip, now);
      if (!access) return;
      const body = await readJson(req);
      if (!deviceStillValid(access)) return unauthorized(res);
      const subscription = cleanSubscription(body.subscription);
      if (!subscription) return send(res, 400, { error: "subscription" });
      const id = subKey(subscription.endpoint);
      const sub = perSubSchedule.hit(id, now);
      if (!sub.ok) return tooMany(res, sub.retryAfterSec);
      const prev = store.subs[id];
      let tokenHash = prev?.tokenHash;
      if (access.kind === "device" && access.id !== id) {
        // Przeglądarka wymieniła subskrypcję (nowy endpoint): token przechodzi na nową, stara znika. Cudzej nie przejmie.
        // Limit liczy też stary wpis — przenoszenie po zmyślonych adresach nie daje świeżego licznika.
        if (prev) return forbidden(res);
        const old = perSubSchedule.hit(access.id, now);
        if (!old.ok) return tooMany(res, old.retryAfterSec);
        tokenHash = access.hash;
        delete store.subs[access.id];
      } else if (!prev && Object.keys(store.subs).length >= LIMITS.subs) {
        return send(res, 503, { error: "full" });
      }
      const items = cleanItems(body.items, Date.now());
      store.subs[id] = { subscription, items, updated: Date.now(), ...(tokenHash ? { tokenHash } : {}) };
      save();
      return send(res, 200, { ok: true, items: items.length });
    }

    if (req.method === "POST" && path === "/unsubscribe") {
      const access = authorize(req, res, ip, now);
      if (!access) return;
      const body = await readJson(req);
      if (!deviceStillValid(access)) return unauthorized(res);
      if (typeof body.endpoint === "string") {
        // Klucz liczymy ze znormalizowanego adresu, jak przy zapisie (`cleanSubscription`).
        const id = subKey(normalizeEndpoint(body.endpoint) ?? body.endpoint);
        if (access.kind === "device" && access.id !== id) return forbidden(res);
        delete store.subs[id];
        save();
      }
      return send(res, 200, { ok: true });
    }

    if (req.method === "POST" && path === "/test") {
      const access = authorize(req, res, ip, now);
      if (!access) return;
      const body = await readJson(req);
      if (!deviceStillValid(access)) return unauthorized(res);
      // `cleanSubscription` przepuszcza tylko adresy serwisów push przeglądarek — nie da się tym kierować żądań gdzie indziej.
      const subscription = cleanSubscription(body.subscription);
      if (!subscription) return send(res, 400, { error: "subscription" });
      const id = subKey(subscription.endpoint);
      if (access.kind === "device" && access.id !== id) return forbidden(res);
      const sub = perSubTest.hit(id, now);
      if (!sub.ok) return tooMany(res, sub.retryAfterSec);
      const result = await sendOne(id, subscription, payloadOf({
        key: `test:${Date.now()}`, title: "Próbne powiadomienie", body: "Serwer powiadomień działa — przypomnienia przyjdą też przy zamkniętej aplikacji.", url: "/",
      }));
      if (result === "gone") { delete store.subs[id]; save(); }
      const ok = result === "ok";
      return send(res, ok ? 200 : 502, { ok });
    }

    send(res, 404, { error: "not-found" });
  } catch (e) {
    // Do klienta tylko stały kod, nie treść wyjątku (mogłaby zdradzać ścieżki i szczegóły środowiska).
    if (e.message === "too-large") return send(res, 413, { error: "too-large" });
    if (e.message === "bad-json") return send(res, 400, { error: "bad-json" });
    console.error("Błąd obsługi żądania", req.method, path, e.message);
    send(res, 500, { error: "server-error" });
  }
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error("Nieobsłużony błąd żądania", e?.message);
    if (!res.headersSent) send(res, 500, { error: "server-error" }); else res.end();
  });
});

// Wolne albo wiszące połączenia (np. slowloris) nie mogą blokować serwera.
server.headersTimeout = 10_000;
server.requestTimeout = 20_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 100;
server.maxConnections = envInt("MAX_CONNECTIONS", 200);

// Bez tokenu nasłuchujemy tylko na localhost — nawet pomyłkowo nie wystawimy otwartego serwera do sieci.
server.listen(PORT, TOKEN ? undefined : "127.0.0.1", () => console.log(`Serwer powiadomień NOTKI na porcie ${PORT}${TOKEN ? "" : " (tylko localhost, bez uwierzytelniania)"}`));
setInterval(() => { tick().catch((e) => console.error("tick", e)); }, TICK_MS);
// Sprzątanie liczników limitów, żeby nie rosły bez końca.
setInterval(() => { const t = Date.now(); for (const l of [perIp, authFails, perSubSchedule, perSubTest]) l.sweep(t); }, 60_000).unref();

// Żaden nieprzewidziany błąd w jednym żądaniu nie może zabić procesu (a z nim wysyłki przypomnień).
process.on("unhandledRejection", (e) => console.error("unhandledRejection", e?.message ?? e));

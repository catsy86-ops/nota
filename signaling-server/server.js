// Serwer sygnalizacyjny WebRTC zgodny z protokołem y-webrtc (subscribe, unsubscribe, publish, ping). Przekazuje dane
// połączenia między urządzeniami; treści notatek nie widzi. Zastępuje `y-webrtc/bin/server.js`, który kończył proces
// po jednej wiadomości niebędącej JSON-em i nie miał żadnych limitów.
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

// Jak w przekaźniku: zła wartość zatrzymuje start, zamiast po cichu dać inny limit. Komunikat podaje nazwę, nie wartość.
const configErrors = [];
function envInt(name, def, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const raw = process.env[name]?.trim();
  if (!raw) return def;
  const n = Number(raw);
  if (Number.isSafeInteger(n) && n >= min && n <= max) return n;
  configErrors.push(`${name} musi być liczbą całkowitą od ${min} do ${max}`);
  return def;
}
/** `PORT=0` — wolny port wybrany przez system (testy). */
const PORT = envInt("PORT", 4444, 0, 65_535);
const MAX_CONNECTIONS = envInt("MAX_CONNECTIONS", 1000);
const MAX_PAYLOAD = 64 * 1024;
const MAX_TOPICS = 100;
const MAX_TOPIC_CHARS = 256;
/** Połączenia w jednym pokoju: urządzenia jednej osoby i ich otwarte karty. */
const MAX_PER_TOPIC = envInt("MAX_PER_TOPIC", 20);
const MESSAGES_PER_MIN = 600;
/** Ruch wywołany przez jedno połączenie na minutę: bajty odebrane oraz rozesłane, czyli wiadomość razy liczba odbiorców. */
const MAX_BYTES_PER_MIN = envInt("MAX_BYTES_PER_MIN", 16 * 1024 * 1024);
/** Odbiorca, który nie nadąża z odbieraniem, jest rozłączany, zamiast zbierać wiadomości w pamięci serwera. */
const MAX_BUFFERED = 1024 * 1024;
/** Co ile serwer sprawdza żywe połączenia i wolne miejsca w pełnych pokojach. */
const PING_MS = envInt("PING_MS", 30_000, 1, 2_147_483_647);
const MAX_PER_IP = envInt("MAX_PER_IP", 100);
/** Na adres i minutę: nowe połączenia oraz ruch. Limity połączenia zeruje połączenie się od nowa, te nie. */
const MAX_NEW_PER_IP = envInt("MAX_NEW_PER_IP", 300);
const MAX_BYTES_PER_IP = envInt("MAX_BYTES_PER_IP", 64 * 1024 * 1024);
/** Klient subskrybuje zaraz po połączeniu; gniazdo bez tematu tylko zajmuje miejsce. */
const SUBSCRIBE_MS = envInt("SUBSCRIBE_MS", 10_000, 1, 2_147_483_647);
/** `TRUST_PROXY=1` tylko za własnym pośrednikiem: adres z ostatniego wpisu X-Forwarded-For (pierwszy da się podrobić). */
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
if (configErrors.length) {
  for (const e of configErrors) console.error(`Konfiguracja: ${e}`);
  process.exit(1);
}

/**
 * Klucz limitu na adres: IPv4 bez zmian, IPv6 — prefiks /64 (jedno łącze ma zwykle całą /64). Kopia `limitKey`
 * z `relay-server/config.js`: obraz Dockera tego serwera zawiera tylko `server.js`.
 */
function limitKey(ip) {
  const trimmed = String(ip ?? "").trim();
  const s = (trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed).split("%")[0].toLowerCase();
  if (!s.includes(":")) return s;
  const [head, tail] = s.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = s.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** Klucz limitu → otwarte połączenia. */
const perIp = new Map();
/** Klucz limitu → nowe połączenia i bajty w bieżącej minucie. */
const recent = new Map();
setInterval(() => recent.clear(), 60_000).unref();
function recentOf(ip) {
  let r = recent.get(ip);
  if (!r) recent.set(ip, r = { opened: 0, bytes: 0 });
  return r;
}
let warnedForwarded = false;
function ipKeyOf(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded && !TRUST_PROXY && !warnedForwarded) {
    warnedForwarded = true;
    console.error("Uwaga: połączenia mają X-Forwarded-For, a TRUST_PROXY jest wyłączone — za pośrednikiem wszyscy dzielą jeden limit połączeń. Ustaw TRUST_PROXY=1, jeśli to Twój pośrednik.");
  }
  const last = TRUST_PROXY ? String(forwarded ?? "").split(",").pop().trim() : "";
  return limitKey(last || req.socket.remoteAddress) || "?";
}

/** Temat → połączenia. */
const topics = new Map();
const validTopic = (t) => typeof t === "string" && t.length > 0 && t.length <= MAX_TOPIC_CHARS;

function send(ws, text) {
  if (ws.readyState !== ws.OPEN) return;
  if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate();
  ws.send(text, () => undefined);
}

function leave(ws, topic) {
  ws.topics.delete(topic);
  const set = topics.get(topic);
  if (!set) return;
  set.delete(ws);
  if (!set.size) topics.delete(topic);
}

/** Dolicza ruch do okna połączenia; ponad limit zamyka połączenie i zwraca `false`. */
function spend(ws, bytes) {
  ws.bytes += bytes;
  const address = recentOf(ws.ip);
  address.bytes += bytes;
  if (ws.bytes <= MAX_BYTES_PER_MIN && address.bytes <= MAX_BYTES_PER_IP) return true;
  ws.close(1008, "za dużo danych");
  return false;
}

function onMessage(ws, raw) {
  // Po `close()` wiadomości z sieci nadal przychodzą, dopóki druga strona nie potwierdzi zamknięcia.
  if (ws.readyState !== ws.OPEN) return;
  const now = Date.now();
  if (now - ws.windowStart >= 60_000) { ws.windowStart = now; ws.messages = 0; ws.bytes = 0; }
  if (++ws.messages > MESSAGES_PER_MIN) return ws.close(1008, "za dużo wiadomości");
  if (!spend(ws, raw.length)) return;
  let msg;
  try { msg = JSON.parse(String(raw)); } catch { return ws.close(1007, "zły JSON"); }
  if (typeof msg !== "object" || msg === null) return ws.close(1007, "zła wiadomość");
  const list = Array.isArray(msg.topics) ? msg.topics.filter(validTopic) : [];
  switch (msg.type) {
    case "subscribe":
      for (const topic of list) {
        if (ws.topics.has(topic)) continue;
        if (!ws.skipped.has(topic) && ws.topics.size + ws.skipped.size >= MAX_TOPICS) return ws.close(1008, "za dużo tematów");
        const set = topics.get(topic) ?? new Set();
        // Pełny pokój jest pomijany bez zamykania: klient y-webrtc po zamknięciu wraca od razu, bez przerwy między próbami,
        // i traciłby też pozostałe pokoje. Gniazdo bez żadnego pokoju zamknie SUBSCRIBE_MS, a klient spróbuje ponownie.
        if (set.size >= MAX_PER_TOPIC) { ws.skipped.add(topic); continue; }
        ws.skipped.delete(topic);
        set.add(ws);
        topics.set(topic, set);
        ws.topics.add(topic);
      }
      return;
    case "unsubscribe":
      for (const topic of list) { ws.skipped.delete(topic); leave(ws, topic); }
      return;
    case "publish": {
      // Tylko do własnych pokoi. Bez zamykania: klient szyfruje w tle, więc publikacja może dojść tuż po `unsubscribe`.
      const receivers = ws.topics.has(msg.topic) ? topics.get(msg.topic) : undefined;
      if (!receivers) return;
      const text = JSON.stringify({ ...msg, clients: receivers.size });
      if (!spend(ws, Buffer.byteLength(text) * receivers.size)) return;
      for (const receiver of receivers) send(receiver, text);
      return;
    }
    case "ping":
      send(ws, '{"type":"pong"}');
  }
}

const server = createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain", "X-Content-Type-Options": "nosniff" });
  res.end("okay");
});
server.headersTimeout = 10_000;
server.requestTimeout = 20_000;
server.maxConnections = MAX_CONNECTIONS;

/**
 * Odmowa przed nawiązaniem połączenia (HTTP 429). Klient y-webrtc zeruje przerwę między próbami po każdym udanym
 * połączeniu, więc odmowa przez `close()` kończyłaby się pętlą, a zamykane gniazda zajmowałyby miejsca innym.
 */
function admit({ req }, done) {
  const ip = ipKeyOf(req);
  const r = recentOf(ip);
  if ((perIp.get(ip) ?? 0) >= MAX_PER_IP || r.opened >= MAX_NEW_PER_IP || r.bytes > MAX_BYTES_PER_IP) return done(false, 429);
  r.opened++;
  done(true);
}

const wss = new WebSocketServer({ server, maxPayload: MAX_PAYLOAD, verifyClient: admit });
wss.on("error", (e) => { console.error("Błąd serwera:", e.code ?? e.name); process.exit(1); });
wss.on("connection", (ws, req) => {
  ws.topics = new Set();
  /** Pokoje, które przy subskrypcji były pełne. */
  ws.skipped = new Set();
  ws.windowStart = Date.now();
  ws.messages = 0;
  ws.bytes = 0;
  // Uszkodzona albo za duża ramka daje `error`; bez nasłuchu Node kończy proces.
  ws.on("error", () => ws.terminate());
  const ip = ws.ip = ipKeyOf(req);
  perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
  const timeout = setTimeout(() => { if (!ws.topics.size) ws.close(1008, "brak subskrypcji"); }, SUBSCRIBE_MS);
  ws.on("close", () => {
    clearTimeout(timeout);
    const n = (perIp.get(ip) ?? 1) - 1;
    if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
  });
  ws.on("pong", () => { ws.idle = false; });
  ws.on("message", (raw) => onMessage(ws, raw));
  ws.on("close", () => { for (const topic of [...ws.topics]) leave(ws, topic); });
});
/**
 * Klient wysyła `subscribe` tylko po połączeniu, więc do pokoju, który był pełny, sam już nie wróci. Gdy jest w nim miejsce,
 * zamykamy tyle czekających połączeń, ile miejsc: wracają od razu, z subskrypcją i ogłoszeniem się innym.
 */
function retrySkipped() {
  const free = new Map();
  for (const ws of wss.clients) {
    if (ws.readyState !== ws.OPEN) continue;
    for (const topic of ws.skipped ?? []) {
      const left = free.get(topic) ?? MAX_PER_TOPIC - (topics.get(topic)?.size ?? 0);
      if (left <= 0) continue;
      free.set(topic, left - 1);
      ws.close(1013, "jest miejsce w pokoju");
      break;
    }
  }
}
setInterval(() => {
  retrySkipped();
  for (const ws of wss.clients) {
    if (ws.idle) { ws.terminate(); continue; }
    ws.idle = true;
    ws.ping();
  }
}, PING_MS).unref();

server.listen(PORT, () => console.log(`Serwer sygnalizacyjny na porcie ${server.address().port}`));

// Serwer sygnalizacyjny WebRTC zgodny z protokołem y-webrtc (subscribe, unsubscribe, publish, ping). Przekazuje dane
// połączenia między urządzeniami; treści notatek nie widzi. Zastępuje `y-webrtc/bin/server.js`, który kończył proces
// po jednej wiadomości niebędącej JSON-em i nie miał żadnych limitów.
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

const envInt = (name, def) => { const n = Number(process.env[name]); return Number.isSafeInteger(n) && n > 0 ? n : def; };
const PORT = envInt("PORT", 4444);
const MAX_CONNECTIONS = envInt("MAX_CONNECTIONS", 1000);
const MAX_PAYLOAD = 64 * 1024;
const MAX_TOPICS = 100;
const MAX_TOPIC_CHARS = 256;
const MAX_PER_TOPIC = 100;
const MESSAGES_PER_MIN = 600;
/** Odbiorca, który nie nadąża z odbieraniem, jest rozłączany, zamiast zbierać wiadomości w pamięci serwera. */
const MAX_BUFFERED = 1024 * 1024;
const PING_MS = 30_000;
const MAX_PER_IP = envInt("MAX_PER_IP", 100);
/** Klient subskrybuje zaraz po połączeniu; gniazdo bez tematu tylko zajmuje miejsce. */
const SUBSCRIBE_MS = envInt("SUBSCRIBE_MS", 10_000);
/** `TRUST_PROXY=1` tylko za własnym pośrednikiem: adres z ostatniego wpisu X-Forwarded-For (pierwszy da się podrobić). */
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const perIp = new Map();
const ipOf = (req) => (TRUST_PROXY && String(req.headers["x-forwarded-for"] ?? "").split(",").pop().trim()) || req.socket.remoteAddress || "?";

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

function onMessage(ws, raw) {
  const now = Date.now();
  if (now - ws.windowStart >= 60_000) { ws.windowStart = now; ws.messages = 0; }
  if (++ws.messages > MESSAGES_PER_MIN) return ws.close(1008, "za dużo wiadomości");
  let msg;
  try { msg = JSON.parse(String(raw)); } catch { return ws.close(1007, "zły JSON"); }
  if (typeof msg !== "object" || msg === null) return ws.close(1007, "zła wiadomość");
  const list = Array.isArray(msg.topics) ? msg.topics.filter(validTopic) : [];
  switch (msg.type) {
    case "subscribe":
      for (const topic of list) {
        if (ws.topics.has(topic)) continue;
        if (ws.topics.size >= MAX_TOPICS) return ws.close(1008, "za dużo tematów");
        const set = topics.get(topic) ?? new Set();
        if (set.size >= MAX_PER_TOPIC) return ws.close(1013, "za dużo połączeń w temacie");
        set.add(ws);
        topics.set(topic, set);
        ws.topics.add(topic);
      }
      return;
    case "unsubscribe":
      for (const topic of list) leave(ws, topic);
      return;
    case "publish": {
      const receivers = validTopic(msg.topic) ? topics.get(msg.topic) : undefined;
      if (!receivers) return;
      const text = JSON.stringify({ ...msg, clients: receivers.size });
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

const wss = new WebSocketServer({ server, maxPayload: MAX_PAYLOAD });
wss.on("error", (e) => { console.error("Błąd serwera:", e.code ?? e.name); process.exit(1); });
wss.on("connection", (ws, req) => {
  ws.topics = new Set();
  ws.windowStart = Date.now();
  ws.messages = 0;
  // Uszkodzona albo za duża ramka daje `error`; bez nasłuchu Node kończy proces.
  ws.on("error", () => ws.terminate());
  const ip = ipOf(req);
  const open = perIp.get(ip) ?? 0;
  if (open >= MAX_PER_IP) return ws.close(1013, "za dużo połączeń z tego adresu");
  perIp.set(ip, open + 1);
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
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.idle) { ws.terminate(); continue; }
    ws.idle = true;
    ws.ping();
  }
}, PING_MS).unref();

server.listen(PORT, () => console.log(`Serwer sygnalizacyjny na porcie ${PORT}`));

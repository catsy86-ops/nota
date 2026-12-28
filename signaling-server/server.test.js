// Prawdziwy proces: złe wiadomości zamykają jedno połączenie, a serwer działa dalej.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { WebSocket } from "ws";

const children = [];
/** Serwer na wolnym porcie; numer portu podaje sam w dzienniku. */
async function start(env = {}) {
  const child = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: "0", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  children.push(child);
  const srv = { child, port: 0, log: "" };
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { srv.log += d; });
  // `close` przychodzi po całym dzienniku, `exit` bywa wcześniej.
  const ended = new Promise((r) => child.once("close", r));
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    srv.port = Number(/na porcie (\d+)/.exec(srv.log)?.[1] ?? 0);
    if (srv.port) return srv;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (child.exitCode !== null) await ended;
  throw new Error(srv.log);
}
let main, child;
before(async () => { main = await start({ MAX_PER_IP: "5", SUBSCRIBE_MS: "700" }); child = main.child; });
after(() => Promise.all(children.filter((c) => c.exitCode === null).map((c) => { const gone = new Promise((r) => c.once("exit", r)); c.kill(); return gone; })));

const connect = (srv, headers) => new Promise((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/`, { headers }); ws.on("open", () => resolve(ws)); ws.on("error", reject); });
const open = () => connect(main);
const next = (ws) => new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error("brak wiadomości")), 3000); ws.once("message", (m) => { clearTimeout(t); resolve(JSON.parse(String(m))); }); });
const closed = (ws) => new Promise((resolve) => ws.once("close", resolve));
const works = async () => { const ws = await open(); ws.send('{"type":"ping"}'); assert.deepEqual(await next(ws), { type: "pong" }); ws.close(); };

test("protokół y-webrtc: publikacja dociera do subskrybentów z liczbą klientów", async () => {
  const [a, b] = [await open(), await open()];
  for (const ws of [a, b]) { ws.send('{"type":"subscribe","topics":["t"]}'); ws.send('{"type":"ping"}'); await next(ws); }
  const got = next(b);
  a.send('{"type":"publish","topic":"t","data":"x"}');
  assert.deepEqual(await got, { type: "publish", topic: "t", data: "x", clients: 2 });
  b.send('{"type":"unsubscribe","topics":["t"]}'); b.send('{"type":"ping"}'); await next(b);
  const own = new Promise((resolve) => a.on("message", (m) => { const j = JSON.parse(String(m)); if (j.data === "y") resolve(j); }));
  a.send('{"type":"publish","topic":"t","data":"y"}');
  assert.equal((await own).clients, 1);
  a.close(); b.close();
});

test("zła wiadomość nie kończy procesu", async () => {
  for (const bad of ["x", "null", "5"]) { const ws = await open(); const c = closed(ws); ws.send(bad); assert.equal(await c, 1007); }
  for (const odd of ['{"type":"subscribe","topics":5}', '{"type":"unsubscribe","topics":{}}', '{"type":"publish","topic":{}}', "[]"]) {
    const ws = await open(); ws.send(odd); ws.send('{"type":"ping"}'); assert.deepEqual(await next(ws), { type: "pong" }); ws.close();
  }
  await works();
  assert.equal(child.exitCode, null, main.log);
});

test("za duża ramka i nadmiar tematów zamykają tylko to połączenie", async () => {
  const big = await open(); big.on("error", () => undefined);
  const c1 = closed(big); big.send("x".repeat(70_000)); await c1;
  const many = await open(); const c2 = closed(many);
  many.send(JSON.stringify({ type: "subscribe", topics: Array.from({ length: 101 }, (_, i) => `t${i}`) }));
  assert.equal(await c2, 1008);
  await works();
  assert.equal(child.exitCode, null, main.log);
});

test("limit połączeń z adresu i czas na subskrypcję zwalniają miejsce", async () => {
  await new Promise((r) => setTimeout(r, 200));
  const five = await Promise.all(Array.from({ length: 5 }, open));
  const ends = five.map(closed);
  await assert.rejects(open(), /429/);
  assert.deepEqual(await Promise.all(ends), Array(5).fill(1008));
  await works();
});

/** Zbiera wiadomości; `sync` czeka, aż serwer obsłuży wszystko, co to połączenie wysłało wcześniej. */
function client(ws) {
  const got = [];
  ws.on("message", (m) => { const j = JSON.parse(String(m)); if (j.type !== "pong") got.push(j); });
  const send = (o) => ws.send(JSON.stringify(o));
  const sync = () => new Promise((resolve) => {
    const on = (m) => { if (JSON.parse(String(m)).type === "pong") { ws.off("message", on); resolve(); } };
    ws.on("message", on); send({ type: "ping" });
  });
  return { ws, got, send, sync };
}
const join = async (srv, topics, headers) => { const c = client(await connect(srv, headers)); c.send({ type: "subscribe", topics }); await c.sync(); return c; };

test("zwykły przebieg y-webrtc przy domyślnych limitach", async () => {
  const srv = await start();
  // Jak w kliencie: po połączeniu subskrypcja wszystkich pokoi i od razu ogłoszenie w każdym, bez czekania na odpowiedź.
  const rooms = ["r", "r-img2"];
  const [a, b] = [client(await connect(srv)), client(await connect(srv))];
  for (const c of [a, b]) {
    c.send({ type: "subscribe", topics: rooms });
    for (const topic of rooms) c.send({ type: "publish", topic, data: "announce" });
    await c.sync();
  }
  await a.sync();
  // Nadawca dostaje też własne wiadomości, tak jak z serwera z pakietu y-webrtc.
  assert.deepEqual(a.got.map((m) => [m.topic, m.clients]), [["r", 1], ["r-img2", 1], ["r", 2], ["r-img2", 2]]);
  assert.equal(b.got.length, 2);
  // Oferta i kandydaci ICE: kilkadziesiąt wiadomości po kilka KB mieści się w limitach.
  for (let i = 0; i < 60; i++) a.send({ type: "publish", topic: "r", data: `${i}-${"x".repeat(6000)}` });
  await a.sync(); await b.sync();
  assert.equal(b.got.length, 62);
  // Ponowna subskrypcja (klient powtarza ją przy każdym ogłoszeniu) nie dubluje odbioru.
  b.send({ type: "subscribe", topics: ["r"] }); await b.sync();
  b.send({ type: "publish", topic: "r", data: "raz" }); await b.sync();
  assert.equal(b.got.filter((m) => m.data === "raz").length, 1);
  b.send({ type: "unsubscribe", topics: ["r"] }); await b.sync();
  a.send({ type: "publish", topic: "r", data: "po" }); await a.sync(); await b.sync();
  assert.ok(!b.got.some((m) => m.data === "po"));
  assert.equal(a.got.at(-1).clients, 1);
  assert.equal(a.ws.readyState, WebSocket.OPEN);
  assert.equal(b.ws.readyState, WebSocket.OPEN);
});

test("publikować można tylko do własnego pokoju, a spóźniona publikacja nie zrywa połączenia", async () => {
  const inside = await join(main, ["cudzy"]);
  const outside = await join(main, ["inny"]);
  outside.send({ type: "publish", topic: "cudzy", data: "obcy" });
  outside.send({ type: "unsubscribe", topics: ["inny"] });
  outside.send({ type: "publish", topic: "inny", data: "spóźniona" });
  await outside.sync(); await inside.sync();
  assert.deepEqual([inside.got, outside.got], [[], []]);
  assert.equal(outside.ws.readyState, WebSocket.OPEN);
  inside.ws.close(); outside.ws.close();
});

test("pełny pokój jest pomijany, a miejsce zwalnia się po wyjściu", async () => {
  const srv = await start({ MAX_PER_TOPIC: "2" });
  const [a, b] = [await join(srv, ["p"]), await join(srv, ["p"])];
  const c = await join(srv, ["p", "drugi"]);
  c.send({ type: "publish", topic: "p", data: "x" });
  c.send({ type: "publish", topic: "drugi", data: "y" });
  await c.sync(); await a.sync();
  assert.deepEqual(c.got.map((m) => m.data), ["y"]);
  assert.equal(a.got.length, 0);
  b.send({ type: "unsubscribe", topics: ["p"] }); await b.sync();
  c.send({ type: "subscribe", topics: ["p"] });
  c.send({ type: "publish", topic: "p", data: "z" }); await c.sync();
  assert.equal(c.got.at(-1).clients, 2);
});

test("domyślnie w pokoju mieści się 20 połączeń", async () => {
  const srv = await start();
  const all = [];
  for (let i = 0; i < 21; i++) all.push(await join(srv, ["d"]));
  all[0].send({ type: "publish", topic: "d", data: "x" }); await all[0].sync(); await all[20].sync();
  assert.equal(all[0].got[0].clients, 20);
  assert.equal(all[20].got.length, 0);
});

test("limit bajtów liczy rozsyłanie i zamyka tylko nadawcę", async () => {
  const srv = await start({ MAX_BYTES_PER_MIN: "20000" });
  // Sam w pokoju: 3 × (4 KB odebrane + 4 KB rozesłane do siebie) przekracza limit dopiero przy trzeciej wiadomości.
  const data = "x".repeat(4000);
  const alone = await join(srv, ["sam"]);
  for (let i = 0; i < 2; i++) alone.send({ type: "publish", topic: "sam", data });
  await alone.sync();
  assert.equal(alone.got.length, 2);
  const aloneEnd = closed(alone.ws);
  alone.send({ type: "publish", topic: "sam", data });
  assert.equal(await aloneEnd, 1008);
  // Ta sama wiadomość przy pięciu odbiorcach przekracza limit od razu i do nikogo nie dociera.
  const room = [];
  for (let i = 0; i < 5; i++) room.push(await join(srv, ["grupa"]));
  const end = closed(room[0].ws);
  room[0].send({ type: "publish", topic: "grupa", data });
  assert.equal(await end, 1008);
  for (const c of room.slice(1)) { await c.sync(); assert.equal(c.got.length, 0); assert.equal(c.ws.readyState, WebSocket.OPEN); }
});

test("limit bajtów liczy też dane, których nikt nie odbiera", async () => {
  const srv = await start({ MAX_BYTES_PER_MIN: "20000" });
  const ws = await connect(srv);
  const end = closed(ws);
  for (let i = 0; i < 6; i++) ws.send(JSON.stringify({ type: "publish", topic: "brak", data: "x".repeat(4000) }));
  assert.equal(await end, 1008);
});

test("adresy IPv6 z jednej /64 mają wspólny limit połączeń, IPv4 osobny", async () => {
  const srv = await start({ TRUST_PROXY: "1", MAX_PER_IP: "2" });
  const via = (ip) => connect(srv, { "X-Forwarded-For": `198.51.100.1, ${ip}` });
  const accepted = async (ip) => {
    let ws;
    try { ws = await via(ip); } catch (e) { assert.match(String(e), /429/); return false; }
    await client(ws).sync();
    return true;
  };
  assert.equal(await accepted("2001:db8:0:1::1"), true);
  assert.equal(await accepted("2001:0DB8:0000:0001:aaaa:bbbb:cccc:dddd"), true);
  assert.equal(await accepted("2001:db8:0:1:ffff::9"), false);
  assert.equal(await accepted("2001:db8:0:2::1"), true);
  assert.equal(await accepted("203.0.113.7"), true);
  assert.equal(await accepted("::ffff:203.0.113.7"), true);
  assert.equal(await accepted("203.0.113.7"), false);
  assert.equal(await accepted("203.0.113.8"), true);
  assert.doesNotMatch(srv.log, /X-Forwarded-For/);
});

test("dziennik: jedno ostrzeżenie o pośredniku, bez adresów, nagłówków, pokoi i treści", async () => {
  const srv = await start();
  const headers = { "X-Forwarded-For": "203.0.113.7", Authorization: "Bearer tajny-token" };
  await (await join(srv, ["bez-naglowka"])).sync();
  assert.doesNotMatch(srv.log, /Uwaga/);
  for (let i = 0; i < 3; i++) {
    const c = await join(srv, ["tajny-pokoj"], headers);
    c.send({ type: "publish", topic: "tajny-pokoj", data: "tajna-tresc" }); await c.sync();
    const end = closed(c.ws); c.ws.send("tajny-smiec"); await end;
  }
  assert.equal(srv.log.match(/TRUST_PROXY=1/g)?.length, 1, srv.log);
  assert.doesNotMatch(srv.log, /tajn|Bearer|203\.0\.113|127\.0\.0\.1|::/);
});

test("zła konfiguracja zatrzymuje start i nie wypisuje wartości, pusta daje domyślną", async () => {
  for (const [name, value] of [["MAX_BYTES_PER_MIN", "16MB"], ["MAX_PER_TOPIC", "0"], ["MAX_PER_IP", "-5"], ["PORT", "70000"], ["SUBSCRIBE_MS", "3000000000"]]) {
    await assert.rejects(start({ [name]: value }), (e) => { assert.match(e.message, new RegExp(`Konfiguracja: ${name} `)); assert.ok(!e.message.includes(value) || value === "0"); return true; });
    assert.equal(children.at(-1).exitCode, 1);
  }
  await start({ MAX_PER_TOPIC: "", MAX_BYTES_PER_MIN: " " });
});

test("gdy w pełnym pokoju zwolni się miejsce, wraca do niego tyle połączeń, ile miejsc", async () => {
  const srv = await start({ MAX_PER_TOPIC: "2", PING_MS: "300" });
  const join = async (topics) => { const ws = await connect(srv); ws.send(JSON.stringify({ type: "subscribe", topics })); ws.send('{"type":"ping"}'); await next(ws); return ws; };
  const [a, b] = [await join(["tekst"]), await join(["tekst"])];
  const waiting = [await join(["tekst", "obrazy"]), await join(["tekst", "obrazy"])];
  const codes = [];
  for (const ws of waiting) ws.on("close", (code) => codes.push(code));
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(codes, [], "pokój nadal pełny: nikogo nie rozłączamy");
  const freed = Promise.race(waiting.map(closed));
  a.close();
  await freed;
  const back = await join(["tekst", "obrazy"]);
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(codes, [1013], "jedno miejsce, jedno połączenie");
  const got = next(b);
  back.send('{"type":"publish","topic":"tekst","data":"x"}');
  assert.equal((await got).data, "x");
  for (const ws of [b, back, ...waiting]) ws.close();
});

test("limit nowych połączeń na minutę liczy też te już zamknięte, osobno dla każdego adresu", async () => {
  const srv = await start({ MAX_NEW_PER_IP: "3", TRUST_PROXY: "1" });
  const from = (ip) => connect(srv, { "x-forwarded-for": ip });
  for (let i = 0; i < 3; i++) { const ws = await from("203.0.113.1"); const c = closed(ws); ws.close(); await c; }
  await assert.rejects(from("203.0.113.1"), /429/);
  const other = await from("203.0.113.2");
  other.send('{"type":"ping"}');
  assert.deepEqual(await next(other), { type: "pong" });
  other.close();
});

test("ruch liczy się też na adres: nowe połączenie nie zeruje limitu, inny adres działa", async () => {
  const srv = await start({ MAX_BYTES_PER_IP: "5000", TRUST_PROXY: "1" });
  const from = (ip) => connect(srv, { "x-forwarded-for": ip });
  const load = JSON.stringify({ type: "x", data: "x".repeat(3000) });
  const first = await from("203.0.113.1");
  first.send(load); first.send('{"type":"ping"}'); await next(first); first.close();
  const second = await from("203.0.113.1");
  const end = closed(second);
  second.send(load);
  assert.equal(await end, 1008);
  await assert.rejects(from("203.0.113.1"), /429/);
  const other = await from("203.0.113.2");
  other.send('{"type":"ping"}');
  assert.deepEqual(await next(other), { type: "pong" });
  other.close();
});

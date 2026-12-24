// Prawdziwy proces: złe wiadomości zamykają jedno połączenie, a serwer działa dalej.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { WebSocket } from "ws";

const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
let child, port, log = "";
before(async () => {
  port = await freePort();
  child = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(port), MAX_PER_IP: "5", SUBSCRIBE_MS: "700" }, stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { log += d; });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return; } catch { /* startuje */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(log);
});
after(async () => { if (child.exitCode === null) { const gone = new Promise((r) => child.once("exit", r)); child.kill(); await gone; } });

const open = () => new Promise((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${port}/`); ws.on("open", () => resolve(ws)); ws.on("error", reject); });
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
  assert.equal(child.exitCode, null, log);
});

test("za duża ramka i nadmiar tematów zamykają tylko to połączenie", async () => {
  const big = await open(); big.on("error", () => undefined);
  const c1 = closed(big); big.send("x".repeat(70_000)); await c1;
  const many = await open(); const c2 = closed(many);
  many.send(JSON.stringify({ type: "subscribe", topics: Array.from({ length: 101 }, (_, i) => `t${i}`) }));
  assert.equal(await c2, 1008);
  await works();
  assert.equal(child.exitCode, null, log);
});

test("limit połączeń z adresu i czas na subskrypcję zwalniają miejsce", async () => {
  await new Promise((r) => setTimeout(r, 200));
  const five = await Promise.all(Array.from({ length: 5 }, open));
  const ends = five.map(closed);
  assert.equal(await closed(await open()), 1013);
  assert.deepEqual(await Promise.all(ends), Array(5).fill(1008));
  await works();
});

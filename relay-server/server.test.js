// Testy odporności całego przekaźnika: prawdziwy proces, anonimowe złośliwe żądania nie mogą go zabić (audyt 2026-11-11).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, connect as netConnect } from "node:net";
import { WebSocket } from "ws";

const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

let child, dir, port, base, log = "";
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "notki-relay-"));
  port = await freePort();
  child = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, RATE_PER_MIN: "10000" }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => { log += d; });
  child.stderr.on("data", (d) => { log += d; });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${base}/health`)).ok) return; } catch { /* startuje */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`przekaźnik nie wystartował: ${log}`);
});
// Sprzątanie po zakończeniu procesu: kill() nie czeka, a serwer mógł jeszcze dopisywać pliki pokoju (ENOTEMPTY w CI).
const stop = async (c) => { if (c && c.exitCode === null) { const gone = new Promise((r) => c.once("exit", r)); c.kill(); await gone; } };
const clean = (d) => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
after(async () => { await stop(child); clean(dir); });

const alive = async () => (await fetch(`${base}/health`)).status === 200 && child.exitCode === null;

function raw(requestText) {
  return new Promise((resolve, reject) => {
    const sock = netConnect(port, "127.0.0.1", () => sock.write(requestText));
    let data = "";
    sock.on("data", (d) => { data += d; });
    sock.on("close", () => resolve(data));
    sock.on("error", reject);
    setTimeout(() => sock.destroy(), 1500);
  });
}

test("ramka WebSocket ponad limit (4096 B) nie zabija procesu", async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((resolve) => { ws.on("open", resolve); ws.on("error", resolve); });
  ws.on("error", () => undefined);
  ws.send("x".repeat(10_000));
  await new Promise((r) => setTimeout(r, 400));
  ws.terminate();
  assert.equal(await alive(), true, log);
});

test("żądanie Upgrade z nieparsowalną ścieżką (`//`, `//[`) nie zabija procesu", async () => {
  for (const path of ["//", "///", "//[", "//a:b", "//%25"]) {
    await raw(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  }
  assert.equal(await alive(), true, log);
});

test("zwykłe żądanie HTTP z dziwną ścieżką też nie zabija procesu", async () => {
  for (const path of ["//", "//[", "//%25"]) await raw(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
  assert.equal(await alive(), true, log);
});

test("subskrypcja z nieistniejącym pokojem kończy się zamknięciem gniazda, a serwer żyje", async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const closed = new Promise((resolve) => ws.on("close", (code) => resolve(code)));
  ws.on("open", () => ws.send(JSON.stringify({ type: "subscribe", room: "a".repeat(64), token: "b".repeat(43) })));
  ws.on("error", () => undefined);
  const code = await Promise.race([closed, new Promise((r) => setTimeout(() => r("timeout"), 3000))]);
  assert.notEqual(code, "timeout");
  assert.equal(await alive(), true, log);
});

test("DELETE /rooms/:id: bez tokenu i ze złym tokenem odmowa, z dobrym kasuje pokój (S13)", async () => {
  const room = "ab".repeat(32);
  const token = "t".repeat(43);
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const created = await fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers: auth, body: JSON.stringify({ data: "AAAA" }) });
  assert.equal(created.status, 200, await created.text());

  assert.equal((await fetch(`${base}/rooms/${room}`, { method: "DELETE" })).status, 401);
  assert.equal((await fetch(`${base}/rooms/${room}`, { method: "DELETE", headers: { Authorization: `Bearer ${"x".repeat(43)}` } })).status, 403);
  assert.equal((await fetch(`${base}/rooms/${room}/updates?since=0`, { headers: auth })).status, 200); // nadal jest

  assert.equal((await fetch(`${base}/rooms/${room}`, { method: "DELETE", headers: auth })).status, 200);
  assert.equal((await fetch(`${base}/rooms/${room}/updates?since=0`, { headers: auth })).status, 404);
  assert.equal((await fetch(`${base}/rooms/${room}`, { method: "DELETE", headers: auth })).status, 404); // drugi raz: nie ma
  assert.equal(await alive(), true, log);
});

test("treść do 22 MB nie jest czytana przed sprawdzeniem pokoju i tokenu (H3): odpowiedź przychodzi bez wysłania treści", async () => {
  const room = "cd".repeat(32);
  const token = "u".repeat(43);
  const created = await fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ data: "AAAA" }) });
  assert.equal(created.status, 200);
  const head = (path, auth, length, method = "POST") => raw(`${method} ${path} HTTP/1.1\r\nHost: x\r\n${auth ? `Authorization: Bearer ${auth}\r\n` : ""}Content-Type: application/json\r\nContent-Length: ${length}\r\nConnection: close\r\n\r\n`);
  // Same nagłówki (treść nigdy nie przychodzi) — serwer odpowiada od razu, zamiast czekać na 20 MB.
  assert.match(await head(`/rooms/${room}/updates`, "x".repeat(43), 20_000_000), /^HTTP\/1\.1 403/);
  assert.match(await head(`/rooms/${"ef".repeat(32)}/updates`, undefined, 20_000_000), /^HTTP\/1\.1 401/);
  assert.match(await head(`/rooms/${room}/updates`, token, 30_000_000), /^HTTP\/1\.1 413/);
  assert.match(await head(`/rooms/${room}/snapshot`, "x".repeat(43), 20_000_000, "PUT"), /^HTTP\/1\.1 403/);
  assert.equal(await alive(), true, log);
});

test("błędna konfiguracja (produkcja bez ALLOWED_ORIGINS, TRUST_PROXY bez pośrednika) zatrzymuje start (S4.3)", async () => {
  for (const env of [{ NODE_ENV: "production" }, { TRUST_PROXY: "1" }, { MAX_ROOMS: "zero" }]) {
    const d = mkdtempSync(join(tmpdir(), "notki-relay-cfg-"));
    try {
      const c = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(await freePort()), DATA_DIR: d, ...env }, stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      c.stderr.on("data", (x) => { err += x; });
      const code = await new Promise((resolve) => c.on("exit", resolve));
      assert.equal(code, 1, JSON.stringify(env));
      assert.match(err, /Konfiguracja:/);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  }
});

test("limit nowych pokoi na adres na dobę: trzeci nowy pokój dostaje 429, zapis do istniejącego nie jest liczony (S4)", async () => {
  const dir2 = mkdtempSync(join(tmpdir(), "notki-relay-lim-"));
  const port2 = await freePort();
  const child2 = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(port2), DATA_DIR: dir2, RATE_PER_MIN: "10000", ROOMS_PER_IP_PER_DAY: "2" }, stdio: "ignore" });
  const b = `http://127.0.0.1:${port2}`;
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${b}/health`)).ok) break; } catch { /* startuje */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    const token = "t".repeat(43);
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const post = (room) => fetch(`${b}/rooms/${room}/updates`, { method: "POST", headers, body: JSON.stringify({ data: "AAAA" }) });
    const ids = ["a1", "b2", "c3"].map((x) => x.repeat(32));
    assert.equal((await post(ids[0])).status, 200);
    assert.equal((await post(ids[1])).status, 200);
    assert.equal((await post(ids[2])).status, 429);
    assert.equal((await post(ids[0])).status, 200); // istniejący pokój: bez limitu
    assert.equal((await post(ids[1])).status, 200);
  } finally {
    await stop(child2);
    clean(dir2);
  }
});


test("dziennik przekaźnika bez tokenu, nagłówków, treści i adresu IP (S4.5)", async () => {
  const token = "L".repeat(43);
  const room = "ef".repeat(32);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "UA-przekaznik-xyz", "X-Forwarded-For": "198.51.100.44" };
  await fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers, body: JSON.stringify({ data: "VFJFU0MtVEFKTkE" }) });
  await fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers, body: "{zly json" });
  await fetch(`${base}/rooms/${room}`, { method: "DELETE", headers: { Authorization: `Bearer ${"Z".repeat(43)}` } });
  await fetch(`${base}/rooms/nie-pokoj/updates`, { headers });
  for (const leak of [token, "Z".repeat(43), "Bearer", "Authorization", "UA-przekaznik-xyz", "198.51.100.44", "VFJFU0MtVEFKTkE", room]) assert.ok(!log.includes(leak), leak);
});

test("/health zwraca tylko { ok: true } (S4.6)", async () => {
  const r = await fetch(`${base}/health`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
});

// ── audyt OWASP 2026-12-24 ──

const authOf = (token) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const roomCount = () => readdirSync(join(dir, "rooms")).length;

test("treść, która nie jest obiektem, i zły wpis dają 4xx i nie zakładają pokoju", async () => {
  const room = "1a".repeat(32);
  const before = roomCount();
  for (const [body, status] of [["null", 400], ["5", 400], ["[]", 400], ['{"data":"!!"}', 413], ["{}", 413]]) {
    const res = await fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers: authOf("k".repeat(43)), body });
    assert.equal(res.status, status, body);
  }
  // Inny token nadal może założyć ten pokój — poprzednie żądania go nie zajęły.
  assert.equal((await fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers: authOf("m".repeat(43)), body: '{"data":"AAAA"}' })).status, 200);
  assert.equal(roomCount(), before + 1);
});

test("zerwane pobieranie bloba nie zostawia otwartego pliku", async () => {
  const room = "2b".repeat(32);
  const token = "n".repeat(43);
  const blob = "3c".repeat(32);
  const put = await fetch(`${base}/rooms/${room}/blobs/${blob}`, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: Buffer.alloc(8 * 1024 * 1024, 7) });
  assert.equal(put.status, 200);
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => {
      const sock = netConnect(port, "127.0.0.1", () => sock.write(`GET /rooms/${room}/blobs/${blob} HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${token}\r\n\r\n`));
      sock.once("data", () => { sock.destroy(); resolve(); });
      sock.on("error", resolve);
    });
  }
  await new Promise((r) => setTimeout(r, 300));
  if (process.platform === "linux") {
    const open = readdirSync(`/proc/${child.pid}/fd`).filter((fd) => { try { return readlinkSync(`/proc/${child.pid}/fd/${fd}`).includes(blob); } catch { return false; } });
    assert.deepEqual(open, []);
  }
  // Na Windows otwarty plik blokuje usunięcie katalogu, więc skasowanie pokoju też jest dowodem.
  assert.equal((await fetch(`${base}/rooms/${room}`, { method: "DELETE", headers: authOf(token) })).status, 200);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(existsSync(join(dir, "blobs", room)), false);
  const trash = join(dir, "trash");
  assert.deepEqual(existsSync(trash) ? readdirSync(trash) : [], []);
  assert.equal(await alive(), true, log);
});

test("spóźnione zamknięcie starego gniazda nie wyłącza powiadomień nowemu pokojowi", async () => {
  const room = "4d".repeat(32);
  const token = "p".repeat(43);
  const post = () => fetch(`${base}/rooms/${room}/updates`, { method: "POST", headers: authOf(token), body: '{"data":"AAAA"}' });
  const subscribe = (paused) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "subscribe", room, token })));
    ws.once("message", () => { if (paused) ws._socket.pause(); resolve(ws); });
  });
  await post();
  const old = await subscribe(true); // nie odbiera ramki zamknięcia, więc zamknie się później
  assert.equal((await fetch(`${base}/rooms/${room}`, { method: "DELETE", headers: authOf(token) })).status, 200);
  await post();
  const fresh = await subscribe(false);
  old.terminate();
  await new Promise((r) => setTimeout(r, 200));
  const updated = new Promise((resolve) => fresh.once("message", (m) => resolve(JSON.parse(String(m)).type)));
  await post();
  assert.equal(await Promise.race([updated, new Promise((r) => setTimeout(() => r("cisza"), 2000))]), "updated");
  fresh.close();
});

test("zawieszona wysyłka jest zrywana, a dobowy limit danych zatrzymuje zapis", async () => {
  const d = mkdtempSync(join(tmpdir(), "notki-relay-idle-"));
  const p = await freePort();
  const c = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(p), DATA_DIR: d, IDLE_TIMEOUT_MS: "800", BYTES_PER_IP_PER_DAY: "1000" }, stdio: "ignore" });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${p}/health`)).ok) break; } catch { /* startuje */ } await new Promise((r) => setTimeout(r, 100)); }
    const started = Date.now();
    await new Promise((resolve) => {
      const sock = netConnect(p, "127.0.0.1", () => sock.write(`POST /rooms/${"5e".repeat(32)}/updates HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${"q".repeat(43)}\r\nContent-Length: 1000\r\n\r\n{`));
      sock.on("close", resolve); sock.on("error", () => undefined); sock.resume();
    });
    assert.ok(Date.now() - started < 5000, "połączenie wisi");
    const post = () => fetch(`http://127.0.0.1:${p}/rooms/${"5e".repeat(32)}/updates`, { method: "POST", headers: authOf("q".repeat(43)), body: JSON.stringify({ data: "A".repeat(600) }) });
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 429);
  } finally { await stop(c); clean(d); }
});

test("odrzucone zakładanie pokoju nie zużywa dobowego limitu, a zerwana wysyłka oddaje bajty", async () => {
  const d = mkdtempSync(join(tmpdir(), "notki-relay-quota-"));
  const p = await freePort();
  const c = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(p), DATA_DIR: d, ROOMS_PER_IP_PER_DAY: "2", BYTES_PER_IP_PER_DAY: "9000", MAX_TOTAL_BYTES: "300" }, stdio: "ignore" });
  const room = (n) => String(n).padStart(2, "0").repeat(32);
  const post = (n, chars) => fetch(`http://127.0.0.1:${p}/rooms/${room(n)}/updates`, { method: "POST", headers: authOf("r".repeat(43)), body: JSON.stringify({ data: "A".repeat(chars) }) }).then((r) => r.status);
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${p}/health`)).ok) break; } catch { /* startuje */ } await new Promise((r) => setTimeout(r, 100)); }
    for (let i = 0; i < 5; i++) assert.equal(await post(1, 400), 507);
    for (let i = 0; i < 4; i++) await new Promise((resolve) => {
      const sock = netConnect(p, "127.0.0.1", () => { sock.write(`POST /rooms/${room(1)}/updates HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${"r".repeat(43)}\r\nContent-Length: 6000\r\n\r\n{`); setTimeout(() => { sock.destroy(); setTimeout(resolve, 100); }, 100); });
      sock.on("error", () => undefined);
    });
    assert.equal(await post(1, 4), 200);
    assert.equal(await post(2, 4), 200);
    assert.equal(await post(3, 4), 429);
  } finally { await stop(c); clean(d); }
});

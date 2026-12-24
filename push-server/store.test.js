// Prawdziwy proces: uszkodzony plik subskrypcji nie znika, a treść `null` nie daje 500 (audyt OWASP 2026-12-24).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

test("uszkodzony store.json zostaje jako .corrupt-…, serwer działa", async () => {
  const dir = mkdtempSync(join(tmpdir(), "notki-push-"));
  writeFileSync(join(dir, "store.json"), '{"subs":{"a":');
  const port = await freePort();
  const token = "t".repeat(32);
  const child = spawn(process.execPath, ["server.js"], { cwd: import.meta.dirname, env: { PATH: process.env.PATH, PORT: String(port), DATA_DIR: dir, PUSH_TOKEN: token }, stdio: "ignore" });
  try {
    const base = `http://127.0.0.1:${port}`;
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(`${base}/health`)).ok; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    assert.ok(up);
    const kept = readdirSync(dir).filter((f) => f.startsWith("store.json.corrupt-"));
    assert.equal(kept.length, 1);
    assert.equal(readFileSync(join(dir, kept[0]), "utf8"), '{"subs":{"a":');
    for (const path of ["/register", "/unsubscribe", "/test"]) {
      const res = await fetch(base + path, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: "null" });
      assert.equal(res.status, 400, path);
    }
  } finally {
    const gone = new Promise((r) => child.once("exit", r)); child.kill(); await gone;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("obraz działa w trybie produkcyjnym", () => {
  assert.match(readFileSync(join(import.meta.dirname, "Dockerfile"), "utf8"), /NODE_ENV=production/);
});

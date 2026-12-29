import path from "node:path";

/** Adres aplikacji w powłoce. Zmiana = nowe pochodzenie, czyli pusta baza danych u wszystkich. */
export const SCHEME = "app";
export const HOST = "notki";
export const ORIGIN = `${SCHEME}://${HOST}`;

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8", ".map": "application/json",
};
export const contentType = (file) => TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";

/** Plik w `root` dla ścieżki z adresu albo `null`, gdy ścieżka jest uszkodzona lub wychodzi poza katalog. */
export function fileFor(root, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return null; }
  if (rel.includes("\0")) return null;
  const full = path.resolve(root, `.${rel.startsWith("/") ? "" : "/"}${rel}`);
  const inside = path.relative(root, full);
  if (inside.startsWith("..") || path.isAbsolute(inside)) return null;
  return inside === "" ? path.join(root, "index.html") : full;
}

/** Nagłówki strony z `vercel.json` (reguła dla wszystkich adresów) — jedno źródło polityki CSP. HSTS dotyczy tylko https. */
export function securityHeaders(vercel) {
  const rule = (vercel.headers ?? []).find((r) => r.source === "/(.*)" && r.headers.some((h) => h.key === "Content-Security-Policy"));
  if (!rule) throw new Error("vercel.json nie ma nagłówka Content-Security-Policy");
  return Object.fromEntries(rule.headers.filter((h) => h.key !== "Strict-Transport-Security").map((h) => [h.key, h.value]));
}

/** Tylko te adresy oddajemy systemowi; `file:` i obce protokoły mogłyby uruchomić program. */
export function isExternal(url) {
  try { return ["https:", "http:", "mailto:", "tel:", "sms:"].includes(new URL(url).protocol); } catch { return false; }
}

/** Strona aplikacji albo plik, który sama utworzyła (`blob:`). `URL.origin` w Node dla własnego protokołu to „null”. */
export function isOwn(url) {
  const u = String(url);
  return u === ORIGIN || u.startsWith(`${ORIGIN}/`) || u.startsWith(`blob:${ORIGIN}/`);
}

const PERMISSIONS = new Set(["notifications", "media", "geolocation", "fullscreen", "clipboard-read", "clipboard-sanitized-write", "fileSystem", "screen-wake-lock", "persistent-storage"]);
export const mayUse = (permission, origin) => PERMISSIONS.has(permission) && isOwn(origin);

/** Zapisane położenie okna, jeśli nadal mieści się na którymś ekranie (odłączony monitor). */
export function visibleBounds(saved, areas) {
  const n = (v) => Number.isFinite(v);
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(n) || saved.width < 360 || saved.height < 400) return null;
  const seen = areas.some((a) => saved.x + 100 < a.x + a.width && saved.x + saved.width - 100 > a.x && saved.y >= a.y - 10 && saved.y + 60 < a.y + a.height);
  return seen ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : null;
}

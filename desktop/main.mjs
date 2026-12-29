import { app, BrowserWindow, dialog, Menu, protocol, screen, session, shell } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { contentType, fileFor, HOST, isExternal, isOwn, mayUse, ORIGIN, SCHEME, securityHeaders, visibleBounds } from "./lib.mjs";

/**
 * Powłoka na komputer: ta sama aplikacja z `dist/` w oknie Electrona. Strona nie dostaje Node ani mostka (`preload`),
 * więc umie tyle co w przeglądarce. Pliki idą spod `app://notki` z nagłówkami bezpieczeństwa z `vercel.json`.
 */
const here = import.meta.dirname;
const WEB = app.isPackaged ? path.join(here, "web") : path.join(here, "..", "dist");
const HEADERS = securityHeaders(JSON.parse(readFileSync(path.join(here, app.isPackaged ? "vercel.json" : "../vercel.json"), "utf8")));

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);
// Ten sam identyfikator co skrót z instalatora — bez niego Windows nie pokazuje powiadomień.
app.setAppUserModelId("pl.kaczy.notki");

let win = null;
const stateFile = () => path.join(app.getPath("userData"), "okno.json");

async function serve(request) {
  const url = new URL(request.url);
  if (url.host !== HOST || !["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 404 });
  const send = async (file) => new Response(await readFile(file), { headers: { ...HEADERS, "Content-Type": contentType(file), "Cache-Control": "no-cache" } });
  const file = fileFor(WEB, url.pathname);
  if (!file) return new Response(null, { status: 400 });
  try { return await send(file); } catch {
    // Adres widoku (`/praca`, `/notatka/…`) to nie plik: router aplikacji sam go rozpozna.
    if ((request.headers.get("accept") ?? "").includes("text/html")) return send(path.join(WEB, "index.html"));
    return new Response(null, { status: 404 });
  }
}

function loadState() {
  try { return JSON.parse(readFileSync(stateFile(), "utf8")); } catch { return null; }
}

function createWindow() {
  const saved = loadState();
  const bounds = visibleBounds(saved, screen.getAllDisplays().map((d) => d.workArea));
  win = new BrowserWindow({
    width: 1280, height: 860, ...bounds, minWidth: 360, minHeight: 480, show: false, title: "NOTKI", backgroundColor: "#0F0D10",
    icon: path.join(WEB, "pwa-192.png"),
    // Przypomnienia mają przyjść o czasie także przy zminimalizowanym oknie.
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  if (saved?.maximized) win.maximize();
  win.once("ready-to-show", () => win?.show());
  win.on("close", () => {
    try { writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch { /* następnym razem okno otworzy się na środku */ }
  });
  win.on("closed", () => { win = null; });
  void win.loadURL(`${ORIGIN}/`);
}

function openOutside(url) {
  if (isExternal(url)) void shell.openExternal(url).catch(() => { /* brak programu dla tego adresu */ });
}

/** Electron nie ma własnego menu pod prawym przyciskiem ani poprawek pisowni. */
function contextMenu(contents, p) {
  const items = [];
  for (const word of p.dictionarySuggestions.slice(0, 5)) items.push({ label: word, click: () => contents.replaceMisspelling(word) });
  if (p.misspelledWord) items.push({ label: "Dodaj do słownika", click: () => contents.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: "separator" });
  if (p.isEditable) items.push({ label: "Wytnij", role: "cut", enabled: p.editFlags.canCut });
  if (p.isEditable || p.selectionText) items.push({ label: "Kopiuj", role: "copy", enabled: p.editFlags.canCopy });
  if (p.isEditable) items.push({ label: "Wklej", role: "paste", enabled: p.editFlags.canPaste }, { label: "Zaznacz wszystko", role: "selectAll" });
  if (isExternal(p.linkURL)) items.push({ label: "Kopiuj adres linku", click: () => contents.executeJavaScript(`navigator.clipboard.writeText(${JSON.stringify(p.linkURL)})`, true).catch(() => {}) });
  if (items.length) Menu.buildFromTemplate(items).popup();
}

app.on("web-contents-created", (_e, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    // Załącznik (PDF, zdjęcie): aplikacja otwiera puste okno i podaje mu swój plik `blob:`.
    if (url === "" || url === "about:blank" || url.startsWith(`blob:${ORIGIN}/`)) {
      return { action: "allow", overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } } };
    }
    openOutside(url);
    return { action: "deny" };
  });
  const guard = (e) => {
    if (isOwn(e.url)) return;
    e.preventDefault();
    openOutside(e.url);
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.on("will-attach-webview", (e) => e.preventDefault());
  contents.on("context-menu", (_ev, p) => contextMenu(contents, p));
  // Bez tego okno z niezapisaną zmianą po prostu nie reaguje na krzyżyk.
  contents.on("will-prevent-unload", (e) => {
    const leave = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(contents) ?? undefined, {
      type: "question", title: "NOTKI", message: "Ostatnia zmiana jeszcze się zapisuje.", detail: "Zamknięcie teraz może ją utracić.",
      buttons: ["Zostań", "Zamknij mimo to"], defaultId: 0, cancelId: 0, noLink: true,
    }) === 1;
    if (leave) e.preventDefault();
  });
});

if (!app.requestSingleInstanceLock()) {
  // Dwa okna z tą samą bazą danych to dwa osobne procesy — drugi start tylko pokazuje pierwsze.
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  app.whenReady().then(() => {
    protocol.handle(SCHEME, serve);
    const s = session.defaultSession;
    s.setPermissionRequestHandler((_wc, permission, done, details) => done(mayUse(permission, details.requestingUrl)));
    s.setPermissionCheckHandler((_wc, permission, origin) => mayUse(permission, origin));
    s.setSpellCheckerLanguages(["pl", "en-US"]);
    // Menu jest ukryte (Alt je pokazuje); trzyma skróty, których Electron bez menu nie zna.
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "Widok", submenu: [
      { label: "Powiększ", role: "zoomIn", accelerator: "CmdOrCtrl+=" }, { label: "Pomniejsz", role: "zoomOut" }, { label: "Rozmiar domyślny", role: "resetZoom" },
      { type: "separator" }, { label: "Pełny ekran", role: "togglefullscreen" }, { label: "Wczytaj ponownie", role: "reload" },
      { type: "separator" }, { label: "Zakończ", role: "quit" },
    ] }]));
    app.on("browser-window-created", (_e, w) => { w.setAutoHideMenuBar(true); w.setMenuBarVisibility(false); });
    createWindow();
  });
  app.on("window-all-closed", () => app.quit());
}

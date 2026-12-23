import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorState, StateField, type Extension, type Range } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { isAttachmentTarget, splitWikiTarget } from "@/lib/wikiLinks";
import { getQueryBlockData, parseQueryBlock, runQueryBlock } from "@/lib/queryBlock";
import { embedPreview } from "@/lib/embeds";
import { embedLineTarget } from "@/lib/embedLines";
import { imageEmbedRef } from "@/lib/imageEmbeds";
import { imageStore } from "@/lib/imageStore";
import { propDisplayText, propValueFor } from "@/lib/noteProps";

/**
 * Podgląd na żywo w CodeMirror (plan rozbudowy, Faza 1, krok 1c).
 * Znaczniki Markdown (`#`, `**`, `*`, `` ` ``, `~~`, `[]()`, `>`) są ukryte poza linią, na której stoi kursor,
 * a treść dostaje styl (nagłówek, pochylenie, pogrubienie, kod, link, cytat).
 *
 * Widżety: pole zadania `- [ ]` (zawsze widoczne, klik odhacza), pozioma linia `---` (poza kursorem)
 * i `[[link]]` (nawiasy znikają poza kursorem, tekst dostaje styl wikilinku; klik na wyrenderowany link
 * otwiera notatkę przez `onWikiClick`, a na linii z kursorem klik tylko ustawia kursor).
 *
 * Dokument się nie zmienia — to tylko dekoracje widoku. Ukryte znaczniki i widżety są „atomowe”,
 * więc strzałki przeskakują przez nie zamiast wchodzić do środka.
 *
 * Obraz `![alt](…)` poza kursorem to etykieta „obraz: opis” (nic nie ładujemy z sieci, jak w czytniku).
 * Osadzenie `![[…]]` w osobnej linii to podgląd notatki albo obraz z magazynu (`_zalaczniki/…`, B2.2).
 * Tabela GFM poza kursorem to prawdziwa tabela (blok, liczy ją `tableField`).
 * Blok ` ```zapytanie ` poza kursorem to tabela wyników (plan Notatek 6.4), tylko do odczytu — pola edytuje się w czytniku.
 * Świadomie bez widżetu: podgląd wzoru (KaTeX, Faza 6 — wymaga nowej zależności).
 */

const HIDDEN = Decoration.replace({});
const EMPHASIS = Decoration.mark({ class: "cm-lp-em" });
const STRONG = Decoration.mark({ class: "cm-lp-strong" });
const CODE = Decoration.mark({ class: "cm-lp-code" });
const STRIKE = Decoration.mark({ class: "cm-lp-strike" });
const LINK = Decoration.mark({ class: "cm-lp-link" });
const WIKI = Decoration.mark({ class: "cm-lp-wiki" });

/** Węzły kodu — `[[...]]` wewnątrz nich zostaje dosłowne. */
const CODE_NODES = new Set(["InlineCode", "FencedCode", "CodeBlock", "CodeText"]);

/** Ten sam kształt co `[[tytuł#nagłówek]]` i `[[cel|tekst]]` w aplikacji (`lib/wikiLinks.ts`). */
const WIKI_LINK = /\[\[[^[\]\n]+\]\]/g;

function insideCode(tree: ReturnType<typeof syntaxTree>, pos: number): boolean {
  for (let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, 1); node; node = node.parent) {
    if (CODE_NODES.has(node.name)) return true;
  }
  return false;
}

/**
 * Pole zadania. Klik zmienia `[ ]` na `[x]` i odwrotnie w dokumencie (przez transakcję CM),
 * więc stan zostaje w tekście notatki, a nie w widżecie.
 */
class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  eq(other: TaskWidget) {
    return other.checked === this.checked;
  }

  toDOM(view: EditorView) {
    // Otoczka 44 × 44 px (cel dotyku WCAG 2.5.5); pole zostaje wizualnie małe, bo marginesy ujemne.
    const hit = document.createElement("span");
    hit.className = "cm-lp-task-hit";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-lp-task";
    box.checked = this.checked;
    box.setAttribute("aria-label", this.checked ? "Zrobione" : "Do zrobienia");
    hit.appendChild(box);
    // Klik obsługujemy sami: przeglądarka nie zmienia stanu pola, o nim decyduje dokument.
    hit.addEventListener("mousedown", (e) => e.preventDefault());
    hit.addEventListener("click", (e) => {
      e.preventDefault();
      const from = view.posAtDOM(hit);
      const mark = view.state.doc.sliceString(from + 1, from + 2);
      if (view.state.doc.sliceString(from, from + 1) !== "[" || !/[ xX]/.test(mark)) return;
      const next = mark === " " ? "x" : " ";
      view.dispatch({ changes: { from: from + 1, to: from + 2, insert: next } });
    });
    return hit;
  }

  ignoreEvent() {
    return true;
  }
}

class RuleWidget extends WidgetType {
  eq() {
    return true;
  }

  toDOM() {
    const hr = document.createElement("hr");
    hr.className = "cm-lp-hr";
    return hr;
  }
}

/** Wciśnięcie na widżecie stawia kursor w jego miejscu (znaczniki wracają do edycji) zamiast zaznaczać DOM widżetu. */
function caretOnPress(view: EditorView, el: HTMLElement) {
  el.addEventListener("mousedown", (e) => {
    e.preventDefault();
    view.dispatch({ selection: { anchor: view.posAtDOM(el) } });
  });
}

/**
 * Obraz `![alt](adres)` poza kursorem. Tak jak czytnik, nic nie ładuje z sieci (piksel śledzący),
 * więc pokazuje etykietę „obraz: opis”. Klik przenosi kursor w znaczniki, żeby dało się je edytować.
 */
class ImageWidget extends WidgetType {
  constructor(readonly alt: string) {
    super();
  }

  eq(other: ImageWidget) {
    return other.alt === this.alt;
  }

  toDOM(view: EditorView) {
    const chip = document.createElement("span");
    chip.className = "cm-lp-image";
    chip.textContent = `obraz: ${this.alt || "zdalny obraz"}`;
    caretOnPress(view, chip);
    return chip;
  }
}

/** Komórki wiersza tabeli GFM (`| a | b |`). Kreskę `\|` traktuje jako zwykły znak, nie jako separator. */
export function tableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

/**
 * Tabela poza kursorem. Komórki to zwykły tekst (bez stylu Markdown w środku — w czytniku jest),
 * a klik przenosi kursor do tabeli, żeby ją edytować jako tekst.
 */
class TableWidget extends WidgetType {
  constructor(readonly rows: string[][]) {
    super();
  }

  eq(other: TableWidget) {
    return JSON.stringify(other.rows) === JSON.stringify(this.rows);
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-table-wrap";
    const table = document.createElement("table");
    table.className = "cm-lp-table";
    const [head, ...body] = this.rows;
    const thead = table.createTHead();
    const headRow = thead.insertRow();
    for (const cell of head ?? []) {
      const th = document.createElement("th");
      th.textContent = cell;
      headRow.appendChild(th);
    }
    const tbody = table.createTBody();
    for (const row of body) {
      const tr = tbody.insertRow();
      for (const cell of row) tr.insertCell().textContent = cell;
    }
    wrap.appendChild(table);
    caretOnPress(view, wrap);
    return wrap;
  }
}

/**
 * Wynik bloku ` ```zapytanie ` w edytorze: nazwy notatek i wartości pól jako zwykły tekst. Dane idą z magazynu
 * `queryBlock` (odświeżanego przez `NotesProvider`), a `version` w `eq` odświeża widżet po zmianie notatek —
 * przy następnej zmianie dokumentu albo ruchu kursora, bo wcześniej pole dekoracji się nie przelicza.
 */
class QueryWidget extends WidgetType {
  constructor(readonly source: string, readonly version: number) {
    super();
  }

  eq(other: QueryWidget) {
    return other.source === this.source && other.version === this.version;
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-table-wrap cm-lp-query";
    const { data } = getQueryBlockData();
    const result = runQueryBlock(parseQueryBlock(this.source), data.notes, { folders: data.folders, propDefs: data.propDefs, linkNotes: [...data.notes, ...(data.archivedNotes ?? [])] });
    const caption = document.createElement("div");
    caption.className = "cm-lp-query-caption";
    caption.textContent = `Zapytanie: ${parseQueryBlock(this.source).query || "wszystkie notatki"} — ${result.rows.length < result.total ? `${result.rows.length} z ${result.total}` : result.total}`;
    wrap.appendChild(caption);
    if (result.rows.length > 0) {
      const table = document.createElement("table");
      table.className = "cm-lp-table";
      const headRow = table.createTHead().insertRow();
      for (const name of ["Notatka", ...result.columns.map((d) => d.name)]) {
        const th = document.createElement("th");
        th.textContent = name;
        headRow.appendChild(th);
      }
      const tbody = table.createTBody();
      for (const n of result.rows) {
        const tr = tbody.insertRow();
        tr.insertCell().textContent = n.title.trim() || "Bez tytułu";
        for (const d of result.columns) tr.insertCell().textContent = propDisplayText(d, propValueFor(d, n.props, n));
      }
      wrap.appendChild(table);
    }
    caretOnPress(view, wrap);
    return wrap;
  }
}

/**
 * `![[notatka]]` sam w linii, poza linią z kursorem: podpis i pierwsze linie osadzonej notatki (`embedPreview`),
 * jak `WikiEmbed` w czytniku, ale tekstem. Dane i odświeżanie — jak w `QueryWidget` (`getQueryBlockData`).
 * Stuknięcie stawia kursor w linii, więc znacznik wraca do edycji.
 */
class EmbedWidget extends WidgetType {
  constructor(readonly target: string, readonly version: number) {
    super();
  }

  eq(other: EmbedWidget) {
    return other.target === this.target && other.version === this.version;
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-embed";
    wrap.dataset.embed = "";
    const preview = embedPreview(this.target, getQueryBlockData().data.notes);
    const caption = document.createElement("div");
    caption.className = "cm-lp-embed-caption";
    caption.textContent = "notice" in preview ? preview.notice : preview.caption;
    wrap.appendChild(caption);
    if (!("notice" in preview)) {
      const body = document.createElement("div");
      body.className = "cm-lp-embed-body";
      body.textContent = preview.lines.join("\n") + (preview.more ? "\n…" : "");
      wrap.appendChild(body);
    }
    caretOnPress(view, wrap);
    return wrap;
  }
}

/** Sprzątanie po widżecie obrazu, przypięte do jego DOM: CM przekazuje DOM nowemu widżetowi, a `destroy` woła ten, który go ma. */
const imageCleanup = new WeakMap<HTMLElement, () => void>();

/**
 * B2.2: obraz z magazynu (`![[_zalaczniki/<sha>.<ext>]]`) sam w linii, poza linią z kursorem — jak w czytniku.
 * Adres to współdzielony object URL z `imageStore`, oddawany w `destroy`; obraz, którego jeszcze nie ma na tym
 * urządzeniu, pokazuje się, gdy dotrze. Stuknięcie stawia kursor w linii, więc znacznik wraca do edycji.
 */
class ImageEmbedWidget extends WidgetType {
  constructor(readonly ref: string) {
    super();
  }

  eq(other: ImageEmbedWidget) {
    return other.ref === this.ref;
  }

  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-image-embed";
    wrap.dataset.imageEmbed = "";
    const img = document.createElement("img");
    img.alt = "Obraz w notatce";
    img.decoding = "async";
    wrap.appendChild(img);
    imageCleanup.set(wrap, imageStore.watchUrl(this.ref, (url) => {
      if (!url) { wrap.title = "Obraz jeszcze nie dotarł na to urządzenie"; return; }
      wrap.removeAttribute("title");
      img.src = url;
    }));
    caretOnPress(view, wrap);
    return wrap;
  }

  destroy(dom: HTMLElement) {
    imageCleanup.get(dom)?.();
    imageCleanup.delete(dom);
  }
}

/** Blok ` ```zapytanie … ``` ` zajmujący całe linie i domknięty; zwraca treść zapytania albo `null`. */
function queryBlockSource(state: EditorState, node: { from: number; to: number }): string | null {
  const doc = state.doc;
  const first = doc.lineAt(node.from);
  const last = doc.lineAt(node.to);
  if (first.from !== node.from || last.to !== node.to || last.number - first.number < 1) return null;
  if (!/^```\s*(zapytanie|query)\s*$/i.test(first.text)) return null;
  if (!/^```\s*$/.test(last.text)) return null;
  const body: string[] = [];
  for (let n = first.number + 1; n < last.number; n++) body.push(doc.line(n).text);
  return body.join("\n");
}

/**
 * Tabela jest blokiem (kilka linii), a ViewPlugin nie może dawać dekoracji blokowych,
 * więc widżety tabel liczy osobne pole (`tableField`). Tabela z kursorem w którejkolwiek linii zostaje tekstem.
 */
function tableIsRendered(state: EditorState, node: { from: number; to: number }, active: Set<number>): boolean {
  const doc = state.doc;
  const first = doc.lineAt(node.from);
  const last = doc.lineAt(node.to);
  // Blok zamienia całe linie; tabela wcięta albo kończąca się w połowie linii zostaje tekstem.
  if (first.from !== node.from || last.to !== node.to) return false;
  for (let n = first.number; n <= last.number; n++) if (active.has(n)) return false;
  return true;
}

function buildTables(state: EditorState): DecorationSet {
  const doc = state.doc;
  const active = activeLineNumbers(state);
  const tree = ensureSyntaxTree(state, doc.length, 200) ?? syntaxTree(state);
  const ranges: Range<Decoration>[] = [];
  // Osadzenia `![[…]]` w osobnych liniach — poza kodem i poza liniami z kursorem.
  for (let n = 1; n <= doc.lines; n++) {
    if (active.has(n)) continue;
    const line = doc.line(n);
    if (!line.text.includes("![[")) continue;
    const target = embedLineTarget(line.text);
    if (target === null || insideCode(tree, line.from + line.text.indexOf("!"))) continue;
    const imageRef = imageEmbedRef(target);
    const widget = imageRef ? new ImageEmbedWidget(imageRef) : new EmbedWidget(target, getQueryBlockData().version);
    ranges.push(Decoration.replace({ widget, block: true }).range(line.from, line.to));
  }
  tree.iterate({
    enter: (node) => {
      if (node.name === "FencedCode") {
        const source = queryBlockSource(state, node);
        if (source === null || !tableIsRendered(state, node, active)) return false;
        ranges.push(Decoration.replace({ widget: new QueryWidget(source, getQueryBlockData().version), block: true }).range(node.from, node.to));
        return false;
      }
      if (node.name !== "Table") return;
      if (!tableIsRendered(state, node, active)) return false;
      const rows: string[][] = [];
      const first = doc.lineAt(node.from).number;
      const last = doc.lineAt(node.to).number;
      for (let n = first; n <= last; n++) {
        // Drugi wiersz to linia separatora (`|---|---|`), nie dane.
        if (n === first + 1) continue;
        rows.push(tableCells(doc.line(n).text));
      }
      ranges.push(Decoration.replace({ widget: new TableWidget(rows), block: true }).range(node.from, node.to));
      return false;
    },
  });
  return Decoration.set(ranges, true);
}

const tableField = StateField.define<DecorationSet>({
  create: buildTables,
  update(value, tr) {
    // Tabele zależą tylko od tekstu i od tego, które linie są aktywne; ruch kursora w tej samej linii nic nie zmienia.
    return tr.docChanged || tr.selection ? buildTables(tr.state) : value;
  },
  provide: (field) => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of((view) => view.state.field(field)),
  ],
});

const HEADING_LEVEL: Record<string, number> = {
  ATXHeading1: 1,
  ATXHeading2: 2,
  ATXHeading3: 3,
  ATXHeading4: 4,
  ATXHeading5: 5,
  ATXHeading6: 6,
  SetextHeading1: 1,
  SetextHeading2: 2,
};

interface LivePreview {
  /** Wszystkie dekoracje (styl i ukrycie). */
  decorations: DecorationSet;
  /** Tylko ukryte znaczniki — zbiór atomowy dla klawiatury. */
  hidden: DecorationSet;
}

/**
 * Tytuł notatki z `[[link]]`, w którym leży `pos`, albo `null`, gdy `pos` nie jest w wikilinku
 * albo wikilink leży na linii z kursorem (wtedy klik ma tylko ustawić kursor, żeby edytować znaczniki).
 */
export function wikiTargetAt(state: EditorState, pos: number): string | null {
  const line = state.doc.lineAt(pos);
  if (activeLineNumbers(state).has(line.number)) return null;
  for (const m of line.text.matchAll(WIKI_LINK)) {
    const start = line.from + (m.index ?? 0);
    const end = start + m[0].length;
    if (pos < start || pos > end) continue;
    if (insideCode(syntaxTree(state), start)) return null;
    const title = splitWikiTarget(m[0].slice(2, -2)).title;
    // Plik z `_zalaczniki/` (obraz w środku zdania) to nie notatka — klik tylko ustawia kursor.
    return title && !isAttachmentTarget(title) ? title : null;
  }
  return null;
}

/** Numery linii, na których jest kursor albo zaznaczenie. Na nich znaczniki zostają widoczne. */
function activeLineNumbers(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number;
    const last = state.doc.lineAt(range.to).number;
    for (let n = first; n <= last; n++) lines.add(n);
  }
  return lines;
}

/** Czysta funkcja: liczy dekoracje dla fragmentu dokumentu. Nie dotyka DOM. */
export function buildLivePreview(state: EditorState, from = 0, to = state.doc.length): LivePreview {
  const doc = state.doc;
  const active = activeLineNumbers(state);
  const ranges: Range<Decoration>[] = [];
  const hiddenRanges: Range<Decoration>[] = [];

  const hide = (start: number, end: number) => {
    hiddenRanges.push(HIDDEN.range(start, end));
    ranges.push(HIDDEN.range(start, end));
  };
  // Znacznik z jedną spacją za nim (`# `, `> `) znika razem ze spacją, inaczej zostaje wcięcie.
  const hideWithSpace = (start: number, end: number) => {
    hide(start, doc.sliceString(end, end + 1) === " " ? end + 1 : end);
  };

  const tree = ensureSyntaxTree(state, to, 200) ?? syntaxTree(state);

  // `[[link]]` nie jest składnią GFM, więc szukamy go w tekście widocznych linii, z pominięciem kodu.
  // Parser widzi go jako link `[Tytuł]` z zewnętrznym `[` w tekście — stąd mapa początek → koniec.
  const wikiAt = new Map<number, number>();
  for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
    const line = doc.line(n);
    for (const m of line.text.matchAll(WIKI_LINK)) {
      const start = line.from + (m.index ?? 0);
      if (!insideCode(tree, start)) wikiAt.set(start, start + m[0].length);
    }
  }

  tree.iterate({
    from,
    to,
    enter: (node) => {
      const name = node.name;
      const parent = node.node.parent?.name ?? "";
      const onActiveLine = active.has(doc.lineAt(node.from).number);

      // `[[cel]]` parser Markdown bierze za link z zagnieżdżonym `[...]`. Wikilinki obsługuje skan niżej,
      // a `false` pomija dzieci węzła, żeby nawiasy nie były ukrywane dwa razy.
      if (name === "Link" && wikiAt.get(node.from - 1) === node.to + 1) return false;

      // Tabela wyrenderowana przez `tableField` — jej środka nie ruszamy.
      if (name === "Table" && tableIsRendered(state, node, active)) return false;
      if (name === "Image") {
        if (onActiveLine) return;
        const alt = /^!\[([^\]]*)\]/.exec(doc.sliceString(node.from, node.to))?.[1] ?? "";
        const image = Decoration.replace({ widget: new ImageWidget(alt) });
        ranges.push(image.range(node.from, node.to));
        hiddenRanges.push(image.range(node.from, node.to));
        return false;
      }

      const level = HEADING_LEVEL[name];
      if (level) {
        ranges.push(Decoration.line({ class: `cm-lp-h${level}` }).range(doc.lineAt(node.from).from));
        return;
      }
      if (name === "Blockquote") {
        const first = doc.lineAt(node.from).number;
        const last = doc.lineAt(node.to).number;
        for (let n = first; n <= last; n++) {
          ranges.push(Decoration.line({ class: "cm-lp-quote" }).range(doc.line(n).from));
        }
        return;
      }
      if (name === "Emphasis") ranges.push(EMPHASIS.range(node.from, node.to));
      else if (name === "StrongEmphasis") ranges.push(STRONG.range(node.from, node.to));
      else if (name === "InlineCode") ranges.push(CODE.range(node.from, node.to));
      else if (name === "Strikethrough") ranges.push(STRIKE.range(node.from, node.to));
      else if (name === "Link") ranges.push(LINK.range(node.from, node.to));

      if (name === "TaskMarker") {
        // Pole zadania jest zawsze widoczne, także na linii z kursorem (jak w Obsidianie).
        const checked = /[xX]/.test(doc.sliceString(node.from + 1, node.from + 2));
        const box = Decoration.replace({ widget: new TaskWidget(checked) });
        ranges.push(box.range(node.from, node.to));
        hiddenRanges.push(box.range(node.from, node.to));
        return;
      }
      if (name === "HorizontalRule") {
        if (onActiveLine) return;
        const rule = Decoration.replace({ widget: new RuleWidget() });
        ranges.push(rule.range(node.from, node.to));
        hiddenRanges.push(rule.range(node.from, node.to));
        return;
      }

      if (onActiveLine) return;
      if (name === "HeaderMark" && parent.startsWith("ATXHeading")) hideWithSpace(node.from, node.to);
      else if (name === "QuoteMark") hideWithSpace(node.from, node.to);
      else if (name === "EmphasisMark" && (parent === "Emphasis" || parent === "StrongEmphasis")) hide(node.from, node.to);
      else if (name === "CodeMark" && parent === "InlineCode") hide(node.from, node.to);
      else if (name === "StrikethroughMark") hide(node.from, node.to);
      else if ((name === "LinkMark" || name === "URL") && parent === "Link") hide(node.from, node.to);
    },
  });

  // Poza kursorem nawiasy wikilinku znikają, a cel dostaje styl. Plik z `_zalaczniki/` w środku zdania zostaje zwykłym tekstem.
  for (const [start, end] of wikiAt) {
    if (isAttachmentTarget(splitWikiTarget(doc.sliceString(start + 2, end - 2)).title)) continue;
    if (active.has(doc.lineAt(start).number)) {
      ranges.push(WIKI.range(start, end));
    } else {
      hide(start, start + 2);
      ranges.push(WIKI.range(start + 2, end - 2));
      hide(end - 2, end);
    }
  }

  return {
    decorations: Decoration.set(ranges, true),
    hidden: Decoration.set(hiddenRanges, true),
  };
}

class LivePreviewPlugin {
  decorations: DecorationSet;
  hidden: DecorationSet;
  private activeKey: string;

  constructor(view: EditorView) {
    const preview = buildLivePreview(view.state, view.viewport.from, view.viewport.to);
    this.decorations = preview.decorations;
    this.hidden = preview.hidden;
    this.activeKey = [...activeLineNumbers(view.state)].join(",");
  }

  update(update: ViewUpdate) {
    // Przebudowa tylko wtedy, gdy zmienił się tekst, widok albo zestaw aktywnych linii.
    const activeKey = [...activeLineNumbers(update.state)].join(",");
    if (!update.docChanged && !update.viewportChanged && activeKey === this.activeKey) return;
    this.activeKey = activeKey;
    const preview = buildLivePreview(update.view.state, update.view.viewport.from, update.view.viewport.to);
    this.decorations = preview.decorations;
    this.hidden = preview.hidden;
  }
}

const livePreviewPlugin = ViewPlugin.fromClass(LivePreviewPlugin, {
  decorations: (plugin) => plugin.decorations,
  provide: (plugin) =>
    EditorView.atomicRanges.of((view) => view.plugin(plugin)?.hidden ?? Decoration.none),
});

/** Style podglądu z tokenów aplikacji (kolory i kroje zmieniają się z motywem). */
const livePreviewTheme = EditorView.baseTheme({
  ".cm-lp-h1": { fontSize: "1.6em", fontWeight: "700", lineHeight: "1.3" },
  ".cm-lp-h2": { fontSize: "1.35em", fontWeight: "700", lineHeight: "1.3" },
  ".cm-lp-h3": { fontSize: "1.15em", fontWeight: "600" },
  ".cm-lp-h4, .cm-lp-h5, .cm-lp-h6": { fontWeight: "600" },
  ".cm-lp-em": { fontStyle: "italic" },
  ".cm-lp-strong": { fontWeight: "700" },
  ".cm-lp-strike": { textDecoration: "line-through" },
  ".cm-lp-code": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    backgroundColor: "var(--muted)",
    borderRadius: "3px",
    padding: "0 0.2em",
  },
  ".cm-lp-link": { color: "var(--primary)", textDecoration: "underline" },
  ".cm-lp-wiki": { color: "var(--primary)", textDecoration: "underline dotted", cursor: "pointer" },
  ".cm-lp-task-hit": {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    verticalAlign: "middle",
    width: "44px",
    height: "44px",
    margin: "-10px -6px -10px -6px",
    cursor: "pointer",
  },
  ".cm-lp-task": {
    width: "1.1em",
    height: "1.1em",
    margin: "0",
    accentColor: "var(--primary)",
    cursor: "pointer",
  },
  ".cm-lp-hr": { border: "0", borderTop: "1px solid var(--border)", margin: "0.9em 0" },
  ".cm-lp-image": {
    display: "inline-block",
    padding: "0 0.4em",
    borderRadius: "3px",
    backgroundColor: "var(--muted)",
    color: "var(--muted-foreground)",
    fontStyle: "italic",
    cursor: "pointer",
  },
  ".cm-lp-table-wrap": { overflowX: "auto", margin: "0.4em 0", cursor: "text" },
  ".cm-lp-query-caption": { fontSize: "0.75em", color: "var(--muted-foreground)", marginBottom: "0.2em" },
  ".cm-lp-table": { borderCollapse: "collapse", fontSize: "0.9em" },
  ".cm-lp-table th, .cm-lp-table td": {
    border: "1px solid var(--border)",
    padding: "0.25em 0.6em",
    textAlign: "left",
    verticalAlign: "top",
  },
  ".cm-lp-table th": { fontWeight: "600", backgroundColor: "var(--muted)" },
  ".cm-lp-embed": {
    margin: "0.25em 0",
    padding: "0.4em 0.75em",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-field, 0.5rem)",
    backgroundColor: "color-mix(in oklab, var(--muted) 30%, transparent)",
    cursor: "text",
  },
  ".cm-lp-embed-caption": { fontSize: "0.8em", fontWeight: "600", color: "var(--muted-foreground)" },
  ".cm-lp-embed-body": { whiteSpace: "pre-wrap", color: "var(--foreground)" },
  ".cm-lp-image-embed": { margin: "0.25em 0", cursor: "text" },
  ".cm-lp-image-embed img": { display: "block", maxWidth: "100%", maxHeight: "20rem", borderRadius: "var(--radius-field, 0.5rem)" },
  ".cm-lp-image-embed img:not([src])": { width: "min(100%, 24rem)", aspectRatio: "16 / 9", backgroundColor: "var(--muted)" },
  ".cm-lp-quote": {
    borderLeft: "3px solid var(--border)",
    paddingLeft: "0.75em",
    color: "var(--muted-foreground)",
  },
});

interface LivePreviewOptions {
  /** Klik na wyrenderowany `[[link]]` — dostaje tytuł notatki (jak `onWikiClick` w czytniku). */
  onWikiClick?: (title: string) => void;
}

/** Rozszerzenie CodeMirror: podgląd na żywo Markdown. */
export function livePreview(opts: LivePreviewOptions = {}): Extension {
  const exts: Extension[] = [livePreviewPlugin, tableField, livePreviewTheme];
  if (opts.onWikiClick) {
    const onWikiClick = opts.onWikiClick;
    // `mousedown`, nie `click`: kliknięcie w link poza kursorem ma otworzyć notatkę, a nie przesuwać kursor.
    exts.push(EditorView.domEventHandlers({
      mousedown(e, view) {
        if (e.button !== 0 || !(e.target instanceof Element) || !e.target.closest(".cm-lp-wiki")) return false;
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos === null) return false;
        const title = wikiTargetAt(view.state, pos);
        if (!title) return false;
        e.preventDefault();
        onWikiClick(title);
        return true;
      },
    }));
  }
  return exts;
}

import { lazy, memo, Suspense, type ComponentType } from "react";
import { cn } from "@/lib/utils";
import { IconButton } from "@/components/ui/icon-button";
import { hasMath } from "@/lib/mathHint";
import type { EmbedContext } from "@/lib/embeds";
import { Bold, Code, Heading2, Italic, Link2, List, Quote } from "lucide-react";

interface MarkdownRendererProps {
  content: string;
  className?: string;
  onWikiClick?: (title: string) => void;
  knownTitles?: Set<string>; // lowercase titles
  /** Zagnieżdżenie osadzeń (wewnętrzne): poziom i notatki otwarte wyżej. */
  embed?: EmbedContext;
  /** Przesunięcie poziomu nagłówków: na karcie tytuł to `h3`, więc `#` z treści ma być niżej (np. 3 → `h4`). */
  headingOffset?: number;
  /** B2.2: stuknięcie w obraz osadzony w treści (klucz z magazynu). */
  onImageClick?: (ref: string) => void;
  /** B2.2: `false` — linie obrazów z magazynu znikają z treści (kafel pokazuje obrazy w swojej galerii). */
  inlineImages?: boolean;
}

// react-markdown z ekosystemem mdast/micromark/hast to kilkadziesiąt KB — ładujemy je
// dopiero, gdy jakaś notatka faktycznie jest renderowana, nie w głównym pakiecie.
// Bez sieci i przed zapisaniem aplikacji na urządzeniu: surowy tekst notatki zamiast ekranu błędu całej aplikacji.
const Impl = lazy<ComponentType<MarkdownRendererProps>>(() => import("./MarkdownRendererImpl").then((m) => ({ default: m.MarkdownRendererImpl }), () => ({ default: RawText })));

function RawText({ content, className }: MarkdownRendererProps) {
  return <div className={cn("whitespace-pre-wrap wrap-break-word", className)}>{content}</div>;
}

/**
 * Czy tekst może zawierać składnię Markdown/GFM (nagłówki, listy, linki, `[[wiki]]`, adresy do
 * autolinkowania, tabele, encje…). Ostrożnie: przy wątpliwości idzie pełny renderer.
 */
const MARKDOWN_HINT = /[*_`#>[\]|~<&\\]|https?:|www\.|@|^\s*(?:[-+]|\d+[.)])\s|^\s*[-=]{2,}\s*$/m;

/** Znacznik bloku `^id` na końcu linii: chowa go tylko renderer Markdown (Faza 3.4). */
const BLOCK_ID_HINT = /(?:^|\s)\^[\p{L}\p{N}-]{1,32}[ \t]*$/mu;

export function needsMarkdown(content: string): boolean {
  return MARKDOWN_HINT.test(content) || BLOCK_ID_HINT.test(content) || hasMath(content);
}

/**
 * Zwykły tekst bez składni (większość krótkich notatek) — bez react-markdown: 300 kafli to
 * 300 parserów i drzew. Wynik jak u renderera: akapity po pustej linii, pojedynczy enter to spacja.
 */
function PlainParagraphs({ content, className }: { content: string; className?: string }) {
  const paragraphs = content.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  return (
    <div className={cn("prose-note leading-relaxed", className)}>
      {paragraphs.map((p, i) => (
        <p key={i} className="text-sm text-foreground/80 leading-relaxed mb-1 last:mb-0">{p}</p>
      ))}
    </div>
  );
}

/** Do czasu pobrania renderera pokazuje surowy tekst w tym samym kontenerze — bez skoku układu. */
export const MarkdownRenderer = memo(function MarkdownRenderer(props: MarkdownRendererProps) {
  if (!needsMarkdown(props.content)) return <PlainParagraphs content={props.content} className={props.className} />;
  return (
    <Suspense fallback={<RawText {...props} />}>
      <Impl {...props} />
    </Suspense>
  );
});

/** Zawsze jeden przewijany rząd: łamany pasek zostawiał na telefonie sam „link” w drugim rzędzie (plan wyglądu, U3).
 *  `py-1 -my-1`: przewijany pasek przycina też w pionie — bez zapasu pierścień fokusu przycisków był ucięty. */
export function FormatToolbar({ onInsert }: { onInsert: (before: string, after: string) => void }) {
  // Ikony zamiast znaków Markdown („B I H • > </> [[ ]]” w 11 px były nieczytelne).
  const tools = [
    { Icon: Bold, before: "**", after: "**", title: "Pogrubienie" },
    { Icon: Italic, before: "_", after: "_", title: "Kursywa" },
    { Icon: Heading2, before: "## ", after: "", title: "Nagłówek" },
    { Icon: List, before: "- ", after: "", title: "Lista punktowana" },
    { Icon: Quote, before: "> ", after: "", title: "Cytat" },
    { Icon: Code, before: "`", after: "`", title: "Kod" },
    { Icon: Link2, before: "[[", after: "]]", title: "Link do notatki" },
  ];

  return (
    <div role="toolbar" aria-label="Formatowanie" className="-my-1 -ml-1.5 flex min-w-0 flex-nowrap items-center gap-0.5 overflow-x-auto py-1 scrollbar-none scroll-fade-x">
      {tools.map(({ Icon, ...t }) => (
        <IconButton key={t.title} size="sm" onClick={() => onInsert(t.before, t.after)} title={t.title} aria-label={t.title}>
          <Icon className="size-3.5" aria-hidden />
        </IconButton>
      ))}
    </div>
  );
}

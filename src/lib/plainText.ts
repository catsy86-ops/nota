/** Dłuższa treść jest ucinana przed regexami — podgląd i fragmenty (`lib/ai/passages.ts`) i tak jej nie użyją. */
const MAX_SOURCE_CHARS = 16_000;

/**
 * Markdown na prosty tekst: obrazy, adresy linków, znaczniki formatowania i HTML odpadają, `[[cel|tekst]]` zostaje tekstem.
 * Klasy znaków mają limit długości i nie przechodzą przez nową linię: niedomknięte `[`, `[[` czy `<` w treści z importu
 * nie skanują reszty tekstu (bez limitu 64 KB samych `[` to ~5 s w głównym wątku).
 */
export function plainText(md: string): string {
  return md.slice(0, MAX_SOURCE_CHARS)
    .replace(/```[\s\S]{0,4000}?```/g, (m) => m.replace(/```\w*/g, ""))
    .replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,2000}\)/g, "")
    .replace(/!\[\[[^\]\n]{0,300}\]\]/g, "")
    .replace(/\[\[([^\]|\n]{1,300})\|([^\]\n]{1,300})\]\]/g, "$2")
    .replace(/\[\[([^\]\n]{1,300})\]\]/g, "$1")
    .replace(/\[([^\]\n]{1,300})\]\([^)\n]{0,2000}\)/g, "$1")
    .replace(/<[^>\n]{1,200}>/g, " ")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]\s\[[ xX]\]|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_~`=]{1,3}/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Treść notatki do dymku i powiadomienia: lista zadań jako „1 z 2 zrobione · pierwsze otwarte”, reszta czystym tekstem. */
export function reminderText(note: { content: string; checklist?: readonly { text: string; checked: boolean }[] }): string {
  const tasks = [...note.content.slice(0, MAX_SOURCE_CHARS).matchAll(/^\s*[-*+] \[([ xX])\] (.+)$/gm)].map((m) => ({ text: m[2], checked: m[1] !== " " })).concat(note.checklist ?? []);
  if (!tasks.length) return plainText(note.content);
  const open = tasks.find((t) => !t.checked);
  return `${tasks.filter((t) => t.checked).length} z ${tasks.length} zrobione${open ? ` · ${plainText(open.text)}` : ""}`;
}

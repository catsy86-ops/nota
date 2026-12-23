import { describe, expect, it } from "vitest";
import { noteImageRefs, restoreZipImages, withZipImages, type ZipImage } from "./zipImages";

const A = "a".repeat(64), B = "b".repeat(64), C = "c".repeat(64);
const files: Record<string, ZipImage> = { [A]: { file: `${A}.png` }, [B]: { file: `${B}.jpg` }, [C]: { skipped: "brak" } };
const write = (content: string, images: string[], depth = 0) => withZipImages(content, images, depth, (r) => files[r] ?? { skipped: "brak" });

describe("zdjęcia w plikach .md eksportu ZIP", () => {
  it("obraz z treści zostaje w swoim miejscu, reszta idzie do sekcji na końcu; odnośniki względem katalogu", () => {
    const md = write(`Przed\n![[_zalaczniki/${A}.png|300]]\nPo`, [A, B], 2);
    expect(md).toBe(`Przed\n![obraz|300](../../_zalaczniki/${A}.png)\nPo\n\n<!-- obrazy -->\n![obraz](../../_zalaczniki/${B}.jpg)`);
    expect(write("", [B])).toBe(`<!-- obrazy -->\n![obraz](_zalaczniki/${B}.jpg)`);
    expect(write("tekst", [])).toBe("tekst");
  });

  it("zdjęcie spoza paczki zostawia czytelną linię, nie martwy odnośnik", () => {
    const md = write(`![[_zalaczniki/${C}.png]]`, [C, "data:image/png;base64,AAAA"]);
    expect(md).toContain(`*Pominięte zdjęcie (brak): ${C}.png*`);
    expect(md).toContain("*Pominięte zdjęcie (brak): nieznany plik*");
    expect(md).not.toMatch(/!\[|data:/);
  });

  it("notatka, w której pominięto wszystkie zdjęcia, też wraca do osadzeń", () => {
    const text = `Przed\n![[_zalaczniki/${C}.png|300]]\nPo`;
    expect(restoreZipImages(write(text, []))).toEqual({ content: text, files: [] });
  });

  it("blok kodu i osadzenie w środku zdania zostają tekstem", () => {
    const code = `\`\`\`\n![[_zalaczniki/${A}.png]]\n\`\`\`\nzdanie ![[_zalaczniki/${A}.png]] dalej`;
    expect(write(code, [])).toBe(code);
    expect(restoreZipImages(code)).toEqual({ content: code, files: [] });
  });

  it.each([
    ["treść i galeria", `Przed\n![[_zalaczniki/${A}.png|300]]\nPo`, [A, B]],
    ["sama galeria", "", [A, B]],
    ["pominięte", `Tekst\n\n![[_zalaczniki/${C}.png]]\n\nkoniec`, [C, "f".repeat(64)]],
    ["niezamknięty blok kodu", "Tekst\n```\nkod", [A]],
    ["własny znacznik w treści", "a\n<!-- obrazy -->\nb", [A]],
    ["bez zdjęć", "a\n<!-- obrazy -->\nb", []],
  ])("odczyt odtwarza treść: %s", (_name, content, images) => {
    const back = restoreZipImages(write(content, images, 1));
    expect(back.content).toBe(content);
    expect(back.files.sort()).toEqual(noteImageRefs(images, content).flatMap((r) => { const f = files[r]; return f && "file" in f ? [f.file] : []; }).sort());
  });

  it("odnośnik do innego pliku i link z sieci zostają bez zmian", () => {
    const text = `![x](../foto.png)\n![y](https://x.pl/_zalaczniki/${A}.png)`;
    expect(restoreZipImages(text)).toEqual({ content: text, files: [] });
  });
});

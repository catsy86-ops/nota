import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  galleryImages, imageEmbedLine, imageEmbedRef, inlineImageRefs, insertBlockAt, missingImageRefs, removeImageEmbed, stripImageEmbeds,
} from "./imageEmbeds";
import { isAttachmentTarget } from "./wikiLinks";
import { rebaseOffset } from "./yTextEdit";

/** Miejsce wstawienia po zmianach w czasie przygotowania obrazu — tak liczy je `insertBlock` w sesji edycji. */
const mapInsertPos = (prev: string, current: string, at: number) => rebaseOffset(prev, current, at, at) ?? current.length;

const A = "a".repeat(64);
const B = "b".repeat(64);

describe("imageEmbeds — postać osadzenia (B2.2)", () => {
  it("linia osadzenia i klucz z celu (wielkość liter, rozszerzenia, tekst po |)", () => {
    expect(imageEmbedLine(A, "png")).toBe(`![[_zalaczniki/${A}.png]]`);
    expect(imageEmbedRef(`_zalaczniki/${A}.png`)).toBe(A);
    expect(imageEmbedRef(`_zalaczniki/${A.toUpperCase()}.JPEG|300`)).toBe(A);
    expect(imageEmbedRef(`_zalaczniki/${A}.svg`)).toBeNull();
    expect(imageEmbedRef(`inny/${A}.png`)).toBeNull();
    expect(imageEmbedRef(`_zalaczniki/${A.slice(1)}.png`)).toBeNull();
    expect(imageEmbedRef("Plan budowy")).toBeNull();
  });

  it("cel z `_zalaczniki/` to plik, nie notatka; notatka o tytule „Plan.png” zostaje celem linku", () => {
    expect(isAttachmentTarget(`_zalaczniki/${A}.webp`)).toBe(true);
    expect(isAttachmentTarget(" _Zalaczniki/zdjęcie.jpg")).toBe(true);
    expect(isAttachmentTarget("Plan.png")).toBe(false);
  });

  it("linia osadzenia w bloku kodu to tekst: nie obraz, nie znika w eksporcie ani przy usuwaniu", () => {
    const content = `\`\`\`\n![[_zalaczniki/${A}.png]]\n\`\`\`\n![[_zalaczniki/${B}.png]]`;
    expect([...inlineImageRefs(content)]).toEqual([B]);
    expect(stripImageEmbeds(content)).toBe(`\`\`\`\n![[_zalaczniki/${A}.png]]\n\`\`\``);
    expect(removeImageEmbed(content, A)).toBeNull();
    // Blok ~~~ zamyka tylko ~~~ (nie ```), jak w CommonMark.
    expect([...inlineImageRefs(`~~~\n\`\`\`\n![[_zalaczniki/${A}.png]]\n~~~\n![[_zalaczniki/${B}.png]]`)]).toEqual([B]);
  });

  it("obrazy w treści liczą się tylko z osadzeń w osobnej linii", () => {
    const content = `Wstęp\n  ![[_zalaczniki/${A}.png]]  \nzdanie ![[_zalaczniki/${B}.png]] w środku\n![[Plan]]`;
    expect([...inlineImageRefs(content)]).toEqual([A]);
    expect(galleryImages([B, A, "stary-data-url"], content)).toEqual([{ ref: B, index: 0 }, { ref: "stary-data-url", index: 2 }]);
    expect(galleryImages(undefined, content)).toEqual([]);
    // Linia z NBSP albo `\r` (import z Windows) to też osadzenie — ta sama reguła co w czytniku i w edytorze.
    expect([...inlineImageRefs(`\u00a0![[_zalaczniki/${B}.png]]\r`)]).toEqual([B]);
  });

  it("obraz z treści spoza `images` (Cofnij, wklejony z innej notatki) do dopisania przy zapisie", () => {
    const content = `![[_zalaczniki/${A}.png]]\n![[_zalaczniki/${B}.jpg]]`;
    expect(missingImageRefs([A], content)).toEqual([B]);
    expect(missingImageRefs(undefined, content)).toEqual([A, B]);
    expect(missingImageRefs([A, B], content)).toEqual([]);
  });

  it("eksport: treść bez linii obrazów, reszta bez zmian", () => {
    expect(stripImageEmbeds(`Przed\n![[_zalaczniki/${A}.png]]\n![[Plan]]\nPo`)).toBe("Przed\n![[Plan]]\nPo");
    expect(stripImageEmbeds("bez obrazów")).toBe("bez obrazów");
  });
});

describe("imageEmbeds — wstawianie i usuwanie bloku", () => {
  it("blok zawsze w osobnych liniach; kursor na początku linii za nim", () => {
    expect(insertBlockAt("", 0, "X")).toEqual({ text: "X\n", caret: 2 });
    expect(insertBlockAt("ab", 1, "X")).toEqual({ text: "a\nX\nb", caret: 4 });
    expect(insertBlockAt("a\nb", 2, "X")).toEqual({ text: "a\nX\nb", caret: 4 });
    expect(insertBlockAt("ab", 2, "X")).toEqual({ text: "ab\nX\n", caret: 5 });
    expect(insertBlockAt("ab", 99, "X").text).toBe("ab\nX\n");
  });

  it("pozycja przesuwa się o tekst dopisany przed nią, nie o dopisany za nią; zmiana w tym miejscu — koniec", () => {
    expect(mapInsertPos("abc", "abc", 1)).toBe(1);
    expect(mapInsertPos("abc", "abcdef", 3)).toBe(3);
    expect(mapInsertPos("abc", "XXabc", 1)).toBe(3);
    expect(mapInsertPos("abc", "aZc", 2)).toBe(2);
    expect(mapInsertPos("abcd", "aZd", 2)).toBe(3);
  });

  it("dopisanie przed albo za miejscem zostawia je między tym samym tekstem (fast-check)", () => {
    fc.assert(fc.property(fc.string(), fc.string(), fc.string(), fc.boolean(), (head, tail, added, before) => {
      const current = before ? added + head + tail : head + tail + added;
      const mapped = mapInsertPos(head + tail, current, head.length);
      if (!before) expect(mapped).toBe(head.length);
      else {
        // Dopisek zaczynający się jak `head` pasuje też do „za pozycją” — wtedy miejsce może wypaść na jego początku.
        expect(current.slice(0, mapped).endsWith(head)).toBe(true);
        expect(current.slice(mapped).endsWith(tail)).toBe(true);
      }
    }));
  });

  it("usunięcie obrazu zdejmuje wszystkie jego linie, a miejsce pierwszej wraca w „Cofnij”", () => {
    const content = `Przed\n![[_zalaczniki/${A}.png]]\nŚrodek\n![[_zalaczniki/${A}.png|200]]\n![[_zalaczniki/${B}.png]]`;
    const cut = removeImageEmbed(content, A);
    expect(cut).toEqual({ text: `Przed\nŚrodek\n![[_zalaczniki/${B}.png]]`, at: 6, line: `![[_zalaczniki/${A}.png]]` });
    expect(insertBlockAt(cut!.text, cut!.at, cut!.line).text).toBe(`Przed\n![[_zalaczniki/${A}.png]]\nŚrodek\n![[_zalaczniki/${B}.png]]`);
    expect(removeImageEmbed(`x ![[_zalaczniki/${A}.png]]`, A)).toBeNull();
    expect(removeImageEmbed("bez osadzeń", A)).toBeNull();
  });

  it("osadzenie w ostatniej linii: miejsce to koniec tekstu", () => {
    const cut = removeImageEmbed(`Tekst\n![[_zalaczniki/${A}.png]]`, A);
    expect(cut).toEqual({ text: "Tekst", at: 5, line: `![[_zalaczniki/${A}.png]]` });
  });
});

import { describe, it, expect } from "vitest";
import { htmlToMarkdown } from "./htmlToMarkdown";

describe("htmlToMarkdown", () => {
  it("nagłówki, pogrubienie i kursywa", () => {
    expect(htmlToMarkdown("<h2>Plan</h2><p>To <strong>ważne</strong> i <em>pilne</em>.</p>")).toBe("## Plan\n\nTo **ważne** i *pilne*.");
  });

  it("listy punktowane i numerowane", () => {
    expect(htmlToMarkdown("<ul><li>mleko</li><li>chleb</li></ul><ol><li>raz</li><li>dwa</li></ol>"))
      .toBe("- mleko\n- chleb\n\n1. raz\n2. dwa");
  });

  it("linki tylko http(s); inne schematy zostają jako tekst", () => {
    expect(htmlToMarkdown('<a href="https://example.com/a">strona</a>')).toBe("[strona](https://example.com/a)");
    expect(htmlToMarkdown('<a href="javascript:alert(1)">klik</a>')).toBe("klik");
  });

  it("kod i bloki kodu", () => {
    expect(htmlToMarkdown("<p>Użyj <code>npm test</code></p>")).toBe("Użyj `npm test`");
    expect(htmlToMarkdown("<pre>a\nb</pre>")).toBe("```\na\nb\n```");
  });

  it("cytat", () => {
    expect(htmlToMarkdown("<blockquote><p>ktoś</p></blockquote>")).toBe("> ktoś");
  });

  it("skrypty, style i obrazy są pomijane, tekst zostaje", () => {
    expect(htmlToMarkdown("<style>p{}</style><script>x()</script><p>tekst<img src='a.png'></p>")).toBe("tekst");
  });

  it("pusty albo bez tekstu → pusty napis", () => {
    expect(htmlToMarkdown("<div></div>")).toBe("");
    expect(htmlToMarkdown("   ")).toBe("");
  });
});

describe("B2.1: tabele, listy zagnieżdżone, obrazy", async () => {
  const { htmlToMarkdown, htmlToMarkdownWithImages } = await import("./htmlToMarkdown");
  it("tabela z nagłówkiem i uciekanym |", () => {
    expect(htmlToMarkdown("<table><tr><th>Rura</th><th>m</th></tr><tr><td>PEX|16</td><td>24</td></tr></table>"))
      .toBe("| Rura | m |\n| --- | --- |\n| PEX\\|16 | 24 |");
  });
  it("link nie wychodzi poza [](): ] w tekście i ) w adresie są uciekane", () => {
    expect(htmlToMarkdown('<p><a href="https://a.pl/x)y">a]b</a></p>')).toBe("[a\\]b](https://a.pl/x%29y)");
  });
  it("lista zagnieżdżona wcięta o 2 spacje", () => {
    expect(htmlToMarkdown("<ul><li>A<ul><li>A1</li></ul></li><li>B</li></ul>")).toBe("- A\n  - A1\n- B");
    expect(htmlToMarkdown("<ol><li>X</li><li>Y<ol><li>Y1</li></ol></li></ol>")).toBe("1. X\n2. Y\n  1. Y1");
  });
  it("obraz http → link bez ładowania, data: → znacznik do zapisu, javascript: odpada", () => {
    expect(htmlToMarkdown('<p><img src="https://a.pl/x.png" alt="Schemat"></p>')).toBe("[obraz: Schemat](https://a.pl/x.png)");
    expect(htmlToMarkdown('<p>a<img src="javascript:alert(1)" alt="z">b</p>')).toBe("azb");
    const r = htmlToMarkdownWithImages('<p>przed<img src="data:image/png;base64,AAAA">po</p>');
    expect(r.images).toHaveLength(1);
    expect(r.markdown).toBe(`przed${r.images[0].marker}po`);
    expect(htmlToMarkdown('<p>przed<img src="data:image/png;base64,AAAA">po</p>')).toBe("przedpo");
  });
});

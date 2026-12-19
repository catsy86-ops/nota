import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";

// Adres obrazu podstawiony: test sprawdza, gdzie czytnik stawia obraz z magazynu, a nie samo wczytywanie bajtów.
vi.mock("@/hooks/useImageUrl", () => ({ useImageUrl: (ref: string) => `blob:${ref.slice(0, 4)}` }));

import { MarkdownRendererImpl as MarkdownRenderer } from "./MarkdownRendererImpl";

const A = "a".repeat(64);

describe("MarkdownRenderer — obraz z magazynu w treści (B2.2)", () => {
  it("osadzenie w osobnej linii to obraz w miejscu linii, nie podgląd notatki", () => {
    const { container } = render(<MarkdownRenderer content={`Przed\n\n![[_zalaczniki/${A}.png]]\n\nPo`} />);
    const fig = container.querySelector("[data-image-embed]");
    expect(fig?.querySelector("img")?.getAttribute("src")).toBe("blob:aaaa");
    expect(container.textContent).not.toContain("Nie ma notatki");
    expect(container.textContent?.indexOf("Przed")).toBeLessThan(container.textContent?.indexOf("Po") ?? 0);
    // Bez obsługi stuknięcia obraz nie jest przyciskiem.
    expect(fig?.querySelector("button")).toBeNull();
  });

  it("stuknięcie w obraz przekazuje jego klucz (galeria w czytniku)", () => {
    const onImageClick = vi.fn();
    const { getByRole } = render(<MarkdownRenderer content={`![[_zalaczniki/${A.toUpperCase()}.jpg|300]]`} onImageClick={onImageClick} />);
    fireEvent.click(getByRole("button", { name: "Powiększ obraz" }));
    expect(onImageClick).toHaveBeenCalledWith(A);
  });

  it("kafel (`inlineImages={false}`): linia obrazu znika, osadzenie notatki i tekst zostają", () => {
    const { container } = render(<MarkdownRenderer content={`Przed\n![[_zalaczniki/${A}.png]]\n![[Plan]]\nPo`} inlineImages={false} />);
    expect(container.querySelector("[data-image-embed]")).toBeNull();
    expect(container.textContent).toContain("Przed");
    expect(container.textContent).toContain("Po");
    expect(container.textContent).not.toContain("_zalaczniki");
  });

  it("osadzenie w bloku kodu zostaje kodem (jak w edytorze)", () => {
    const { container } = render(<MarkdownRenderer content={"```\n![[_zalaczniki/" + A + ".png]]\n```"} />);
    expect(container.querySelector("[data-image-embed]")).toBeNull();
    expect(container.querySelector("code")?.textContent).toContain(`![[_zalaczniki/${A}.png]]`);
  });

  it("plik obrazu w środku zdania zostaje tekstem, nie linkiem do brakującej notatki", () => {
    const { container } = render(<MarkdownRenderer content={`zdjęcie ![[_zalaczniki/${A}.png]] i [[Plan]]`} knownTitles={new Set(["plan"])} />);
    expect(container.textContent).toContain(`_zalaczniki/${A}.png`);
    expect([...container.querySelectorAll("[data-wiki-link]")].map((n) => n.textContent)).toEqual(["Plan"]);
  });
});

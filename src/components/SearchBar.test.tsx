import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SearchBar } from "./SearchBar";

vi.mock("@/hooks/NotesProvider", () => ({ useNotesContext: () => ({ allLabels: [], folders: [] }) }));
afterEach(cleanup);

describe("SearchBar: pole mówi, co przeszukuje (2.3)", () => {
  it.each([
    ["/", "Szukaj notatek...", "Szukaj w notatkach"],
    ["/przypomnienia", "Szukaj terminów…", "Szukaj terminów"],
    ["/skrzynka", "Szukaj w Skrzynce…", "Szukaj w Skrzynce"],
    ["/kosz", "Szukaj w Koszu…", "Szukaj w Koszu"],
    ["/folder/abc", "Szukaj w folderze…", "Szukaj w folderze"],
  ])("%s", (path, hint, name) => {
    render(<MemoryRouter initialEntries={[path]}><SearchBar value="" onChange={() => {}} /></MemoryRouter>);
    expect(screen.getByRole("searchbox", { name }).getAttribute("placeholder")).toBe(hint);
  });
});

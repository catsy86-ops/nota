import { describe, it, expect } from "vitest";
import {
  cleanLabelPath, labelDepth, parentLabel, isUnderLabel, noteMatchesLabel, renameLabelBranch, buildLabelRows, visibleLabelRows, LABEL_MAX_DEPTH,
} from "./labelTree";

describe("cleanLabelPath", () => {
  it("przycina segmenty i usuwa puste", () => {
    expect(cleanLabelPath(" budowa / łazienka ")).toBe("budowa/łazienka");
    expect(cleanLabelPath("a//b")).toBe("a/b");
    expect(cleanLabelPath("/a/")).toBe("a");
    expect(cleanLabelPath("   ")).toBe("");
  });

  it("ogranicza głębokość", () => {
    const deep = Array.from({ length: LABEL_MAX_DEPTH + 3 }, (_, i) => `s${i}`).join("/");
    expect(labelDepth(cleanLabelPath(deep))).toBe(LABEL_MAX_DEPTH);
  });
});

describe("hierarchia", () => {
  it("głębokość i rodzic", () => {
    expect(labelDepth("budowa")).toBe(1);
    expect(labelDepth("budowa/łazienka")).toBe(2);
    expect(parentLabel("budowa/łazienka")).toBe("budowa");
    expect(parentLabel("budowa")).toBeNull();
  });

  it("poddrzewo: ta sama nazwa i dzieci, ale nie prefiks innego słowa", () => {
    expect(isUnderLabel("budowa/łazienka", "budowa")).toBe(true);
    expect(isUnderLabel("budowa", "budowa")).toBe(true);
    expect(isUnderLabel("budowana", "budowa")).toBe(false);
  });

  it("filtr po rodzicu obejmuje dzieci", () => {
    expect(noteMatchesLabel(["budowa/łazienka"], "budowa")).toBe(true);
    expect(noteMatchesLabel(["budowa/łazienka"], "budowa/łazienka")).toBe(true);
    expect(noteMatchesLabel(["budowa/łazienka"], "budowa/kuchnia")).toBe(false);
    expect(noteMatchesLabel([], "budowa")).toBe(false);
  });
});

describe("renameLabelBranch", () => {
  it("przepina gałąź i całe poddrzewo, resztę zostawia", () => {
    const out = renameLabelBranch(["budowa", "budowa/łazienka", "budowana", "dom"], "budowa", "dom/remont");
    expect(out).toEqual(["dom/remont", "dom/remont/łazienka", "budowana", "dom"]);
  });

  it("bez duplikatów, gdy nowa nazwa już istnieje", () => {
    expect(renameLabelBranch(["a", "b"], "a", "b")).toEqual(["b"]);
  });
});

describe("buildLabelRows", () => {
  it("rodzic przed dziećmi, dzieci nie mieszają się z rodzeństwem", () => {
    const rows = buildLabelRows(["ab", "a/c", "a/b", "a/b/x"]);
    expect(rows.map((r) => r.label)).toEqual(["a", "a/b", "a/b/x", "a/c", "ab"]);
  });

  it("ma głębokość, nazwę wyświetlaną i znacznik dzieci", () => {
    const rows = buildLabelRows(["budowa/łazienka"]);
    expect(rows).toEqual([
      { label: "budowa", depth: 1, name: "budowa", hasChildren: true },
      { label: "budowa/łazienka", depth: 2, name: "łazienka", hasChildren: false },
    ]);
  });
});

describe("planLabelRename (Notatki 3.4)", () => {
  it("liczy notatki z gałęzi, rozpoznaje scalenie i zachowuje etykiety do cofnięcia", async () => {
    const { planLabelRename } = await import("./labelTree");
    const notes = [{ id: "a", labels: ["dom/kuchnia"] }, { id: "b", labels: ["dom"] }, { id: "c", labels: ["praca"] }];
    const all = ["dom", "dom/kuchnia", "praca"];
    const rename = planLabelRename(notes, all, "dom", "mieszkanie");
    expect(rename).toMatchObject({ target: "mieszkanie", merge: false });
    expect(rename.affected.map((n) => n.id)).toEqual(["a", "b"]);
    expect(planLabelRename(notes, all, "dom", "praca").merge).toBe(true);
    expect(planLabelRename(notes, all, "dom", "  dom ").target).toBeNull();
    expect(planLabelRename(notes, all, "dom", "").target).toBeNull();
  });
});

describe("visibleLabelRows (N3: zwijanie gałęzi w pasku)", () => {
  const rows = buildLabelRows(["budowa/łazienka/płytki", "budowa/kuchnia", "dom"]);
  const labels = (r: ReturnType<typeof visibleLabelRows>) => r.map((x) => x.row.label);
  it("bez zwiniętych — całe drzewo; liście w drzewie z gałęziami wyrównane", () => {
    const r = visibleLabelRows(rows, () => false, null);
    expect(labels(r)).toEqual(["budowa", "budowa/kuchnia", "budowa/łazienka", "budowa/łazienka/płytki", "dom"]);
    expect(r.find((x) => x.row.label === "dom")?.aligned).toBe(true);
    expect(r.find((x) => x.row.label === "budowa")?.aligned).toBe(false);
  });
  it("zwinięta gałąź chowa wszystkich potomków, nie siebie", () => {
    const r = visibleLabelRows(rows, (l) => l === "budowa", null);
    expect(labels(r)).toEqual(["budowa", "dom"]);
    expect(r[0].open).toBe(false);
  });
  it("aktywna etykieta głębiej w zwiniętej gałęzi trzyma ją otwartą", () => {
    const r = visibleLabelRows(rows, (l) => l === "budowa", "budowa/łazienka/płytki");
    expect(labels(r)).toContain("budowa/łazienka/płytki");
    expect(r[0].open).toBe(true);
  });
  it("zwinięcie samej aktywnej etykiety ją zwija", () => {
    const r = visibleLabelRows(rows, (l) => l === "budowa/łazienka", "budowa/łazienka");
    expect(labels(r)).not.toContain("budowa/łazienka/płytki");
  });
  it("płaska lista bez gałęzi — bez miejsca na chevron", () => {
    expect(visibleLabelRows(buildLabelRows(["a", "b"]), () => false, null).every((x) => !x.aligned)).toBe(true);
  });
});

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { TAGS } from "../a11y/shared";

/**
 * Axe (WCAG 2.2 AA) na części Planów. Miękka asercja: jeden przebieg pokazuje naruszenia we wszystkich narzędziach.
 * Przed badaniem dymki znikają (na chwilę leżą na przyciskach), kursor schodzi z planu, a panel wraca na górę: jego
 * przyklejony uchwyt na telefonie zasłania przewinięte przyciski i axe bierze je za cele poniżej 24 px.
 */
export async function auditPlan(page: Page, what: string, include = "[data-testid='plan-editor']"): Promise<void> {
  await page.addStyleTag({ content: "[data-sonner-toaster]{display:none!important}" });
  await page.mouse.move(2, 2);
  await page.evaluate(() => {
    const editor = document.querySelector("[data-testid='plan-editor']");
    editor?.querySelector("aside")?.scrollTo({ top: 0, behavior: "instant" });
    // Jak po otwarciu analizy: na komputerze strona stoi przy edytorze.
    if (window.innerWidth >= 640) editor?.scrollIntoView({ block: "start", behavior: "instant" });
  });
  const { violations } = await new AxeBuilder({ page }).include(include).withTags(TAGS).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(" ")} [${n.any[0]?.message ?? n.html.slice(0, 160)}]`).join(" | ")}`), `axe: ${what}`).toEqual([]);
}

/** Wymiary rysunku `planDxf` (milimetry). */
export const DXF_W = 20_000;
export const DXF_H = 12_000;

/** DXF: warstwy ZW, KAN i ARCH (wyłączona), trzy bloki ZAWOR, opis „%%c25 ZW”; `extra` — dodatkowe warstwy po jednej linii. */
export function planDxf(extra: readonly string[] = []): Buffer {
  const line = (l: string, x1: number, y1: number, x2: number, y2: number) => `0\nLINE\n8\n${l}\n10\n${x1}\n20\n${y1}\n11\n${x2}\n21\n${y2}`;
  const layer = (name: string, color: number) => `0\nLAYER\n2\n${name}\n70\n0\n62\n${color}`;
  const parts = [
    "999\nNOTKI test", "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n9\n$DWGCODEPAGE\n3\nANSI_1250\n9\n$INSUNITS\n70\n4\n0\nENDSEC",
    "0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER", layer("ZW", 5), layer("KAN", 3), layer("ARCH", -7), ...extra.map((name) => layer(name, 1)), "0\nENDTAB\n0\nENDSEC",
    "0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n8\n0\n2\nZAWOR\n70\n0\n10\n0\n20\n0", line("0", -150, -150, 150, 150), line("0", -150, 150, 150, -150), "0\nENDBLK\n0\nENDSEC",
    "0\nSECTION\n2\nENTITIES",
    "0\nLWPOLYLINE\n8\nARCH\n90\n4\n70\n1\n10\n0\n20\n0\n10\n20000\n20\n0\n10\n20000\n20\n12000\n10\n0\n20\n12000",
    line("ZW", 1000, 1000, 11000, 1000),
    line("ZW", 11000, 1000, 11000, 9000),
    "0\nARC\n8\nKAN\n10\n15000\n20\n6000\n40\n2000\n50\n0\n51\n180",
    "0\nLWPOLYLINE\n8\nKAN\n90\n2\n70\n0\n10\n13000\n20\n3000\n42\n0.5\n10\n17000\n20\n3000",
    "0\nTEXT\n8\nZW\n10\n4000\n20\n1300\n40\n300\n1\n%%c25 ZW",
    ...[3000, 6000, 9000].map((x) => `0\nINSERT\n8\nZW\n2\nZAWOR\n10\n${x}\n20\n1000`),
    ...extra.map((name, i) => line(name, 1000, 10_000 + i * 200, 5000, 10_000 + i * 200)),
    "0\nENDSEC\n0\nEOF",
  ];
  return Buffer.from(parts.join("\n"), "latin1");
}

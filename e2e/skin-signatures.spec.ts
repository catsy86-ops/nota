import { test, expect, type Page } from "@playwright/test";

/** Sygnatury ruchu stylów (plan rozbudowy, Faza 1b). Efekty w transform/opacity; ograniczony ruch = stan końcowy bez animacji. */
/**
 * `dawn: false` (domyślnie) oznacza dzień jako już otwarty: sygnał „dawn” z montowania aplikacji nie nadpisze
 * wtedy sygnału, który sprawdza test (wyścig „dawn” z „view” przy kliknięciu tuż po starcie, Plan-nowy 1.2).
 */
async function open(page: Page, skin: string, motion: "full" | "reduced" = "full", { dawn = false } = {}) {
  await page.addInitScript(
    ([s, m, d]) => {
      localStorage.setItem("kaczy.tour.seen.v1", "1");
      localStorage.setItem("kaczy.skin.v1", JSON.stringify(s));
      localStorage.setItem("kaczy.motion.v1", JSON.stringify(m));
      const t = new Date();
      if (!d) localStorage.setItem("kaczy.sig.dawn.v1", `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`);
    },
    [skin, motion, dawn] as const,
  );
  await page.goto("/");
}

/**
 * Zapisuje każdy sygnał stylu (`html[data-sig]`) z animacją `.paper-grid::before` w chwili ustawienia.
 * Sygnał trwa 1,4 s, a zmiana widoku idzie przez View Transition — odczyt zaraz po kliknięciu bywał za wcześnie albo za późno.
 */
async function recordSignals(page: Page): Promise<() => Promise<{ sig: string; name: string }[]>> {
  await page.evaluate(() => {
    const w = window as Window & { __sigs?: { sig: string; name: string }[] };
    w.__sigs = [];
    const root = document.documentElement;
    new MutationObserver(() => {
      const sig = root.dataset.sig;
      const grid = document.querySelector(".paper-grid");
      if (sig && grid) w.__sigs!.push({ sig, name: getComputedStyle(grid, "::before").animationName });
    }).observe(root, { attributes: true, attributeFilter: ["data-sig"] });
  });
  return () => page.evaluate(() => (window as Window & { __sigs?: { sig: string; name: string }[] }).__sigs ?? []);
}

test("Zeszyt: pióro podkreśla nagłówek (animacja na ::after)", async ({ page }) => {
  await open(page, "zeszyt");
  const anim = await page.locator("h1, h2").first().evaluate((el) => getComputedStyle(el, "::after").animationName);
  expect(anim).toBe("zeszyt-pen");
});

test("Zeszyt przy ograniczonym ruchu: podkreślenie od razu pełne, bez animacji", async ({ page }) => {
  await open(page, "zeszyt", "reduced");
  const style = await page.locator("h1, h2").first().evaluate((el) => {
    const cs = getComputedStyle(el, "::after");
    return { anim: cs.animationName, transform: cs.transform };
  });
  expect(style.anim).toBe("none");
  // Macierz tożsamości (scaleX 1), a nie 0×: stan końcowy animacji, a nie ukryta kreska.
  expect(style.transform).toBe("matrix(1, 0, 0, 1, 0, 0)");
});

test("Plan: siatka wjeżdża przy otwarciu, a przy ograniczonym ruchu jest od razu widoczna", async ({ page }) => {
  await open(page, "plan");
  const grid = page.locator(".paper-grid");
  await expect(grid).toHaveCount(1);
  expect(await grid.evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("plan-draw");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const after = await page.locator(".paper-grid").evaluate((el) => {
    const cs = getComputedStyle(el, "::before");
    return { anim: cs.animationName, opacity: cs.opacity };
  });
  expect(after.anim).toBe("none");
  expect(after.opacity).toBe("1");
});

test("Neon: poświata kafla przy fokusie klawiatury", async ({ page }) => {
  await open(page, "neon");
  const title = `Neon-fokus ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByRole("heading", { name: title, exact: true }).click();
  const anim = await page.locator(".note-card:focus-within").first().evaluate((el) => getComputedStyle(el, "::after").animationName);
  expect(anim).toBe("neon-flare");
});

async function saveNoteAndReadSignal(page: Page, title: string): Promise<string | undefined> {
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  return page.evaluate(() => document.documentElement.dataset.sig);
}

test("Miedź: zapis puszcza parę z rury (animacja na paper-grid::after)", async ({ page }) => {
  await open(page, "miedz");
  const title = `Miedz-para ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  // Sygnał trwa ~1,4 s; odczyt zaraz po zapisie.
  const anim = await page.locator(".paper-grid").evaluate((el) => {
    return { sig: document.documentElement.dataset.sig, anim: getComputedStyle(el, "::after").animationName };
  });
  expect(anim.sig).toBe("save");
  expect(anim.anim).toBe("miedz-steam");
});

test("Hydraulika: zapis wypełnia rurę falą, a przy ograniczonym ruchu nie ma animacji", async ({ page }) => {
  await open(page, "hydraulika");
  const title = `Hydro-fala ${Date.now()}`;
  const sig = await saveNoteAndReadSignal(page, title);
  expect(sig).toBe("save");
  const anim = await page.locator(".hydro-bubbles").evaluate((el) => getComputedStyle(el, "::after").animationName);
  expect(anim).toBe("hydro-fill");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  const again = await saveNoteAndReadSignal(page, `${title} r`);
  expect(again).toBe("save");
  const reduced = await page.locator(".hydro-bubbles").evaluate((el) => getComputedStyle(el, "::after").animationName);
  expect(reduced).toBe("none");
});

test("Matryca: zmiana widoku spływa kaskadą kolumn (sygnał view)", async ({ page }) => {
  await open(page, "matrix");
  const seen = await recordSignals(page);
  await page.getByRole("button", { name: "Dziś", exact: true }).first().click();
  await expect.poll(seen).toContainEqual({ sig: "view", name: "matrix-cascade" });
});

test("Zeszyt: zmiana widoku przewraca kartkę", async ({ page }) => {
  await open(page, "zeszyt");
  const seen = await recordSignals(page);
  await page.getByRole("button", { name: "Dziś", exact: true }).first().click();
  await expect.poll(seen).toContainEqual({ sig: "view", name: "zeszyt-flip" });
});

test("Neon: pierwsze uruchomienie dnia rozbłyska nagłówek", async ({ page }) => {
  await open(page, "neon", "full", { dawn: true });
  const info = await page.evaluate(() => ({
    sig: document.documentElement.dataset.sig,
    anim: getComputedStyle(document.querySelector("h1")!).animationName,
  }));
  expect(info.sig).toBe("dawn");
  expect(info.anim).toBe("neon-ignite");
});

test("Zorza: wstęgi są przesuwane zmienną paralaksy (translate), a nie zmieniają dryfu", async ({ page }) => {
  await open(page, "zorza");
  const t = await page.locator(".paper-grid").evaluate((el) => {
    const cs = getComputedStyle(el, "::after");
    return { translate: cs.translate, anim: cs.animationName };
  });
  expect(t.anim).toBe("aurora-drift");
  expect(t.translate).not.toBe("none");
  // Przewinięcie przesuwa wstęgi; zmienna siedzi na tle, nie na `<html>` (C1 8.3: na `<html>` przeliczała całe drzewo).
  await page.setViewportSize({ width: 1280, height: 300 });
  await page.mouse.move(640, 200);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.locator(".paper-grid").evaluate((el) => getComputedStyle(el, "::after").translate)).not.toBe(t.translate);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--sig-scroll"))).toBe("");
});

test("Neon: przypięcie notatki rozbłyskuje przypięte kafle (sygnał pin)", async ({ page }) => {
  await open(page, "neon");
  const title = `Neon-pin ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  await page.getByRole("article", { name: title }).hover();
  await page.getByRole("button", { name: "Przypnij" }).first().click({ force: true });
  const info = await page.locator(".note-card[data-pinned]").first().evaluate((el) => ({
    sig: document.documentElement.dataset.sig,
    anim: getComputedStyle(el, "::before").animationName,
  }));
  expect(info.sig).toBe("pin");
  expect(info.anim).toBe("neon-pin");
});

test("Plan: zaznaczony kafel dostaje linię wymiarową, która się rysuje", async ({ page }) => {
  await open(page, "plan");
  const title = `Plan-wymiar ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByText("Zapisz notatkę...")).toBeVisible();

  const card = page.getByRole("article", { name: title });
  // Zaznaczenie w trybie zbiorczym ustawia `data-selected` (ta sama flaga, której używa `NoteCard`).
  await card.evaluate((el) => el.setAttribute("data-selected", ""));
  const anim = await card.evaluate((el) => getComputedStyle(el, "::after").animationName);
  expect(anim).toBe("plan-dimension");
});

test("Zorza: zmiana na tę skórkę wpływa falą gwiazd", async ({ page }) => {
  await open(page, "plan");
  await page.getByRole("button", { name: "Ustawienia" }).first().click();
  await page.getByRole("tab", { name: "Wygląd" }).click();
  await page.locator('[data-skin-option="zorza"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("data-skin", "zorza");
  const info = await page.evaluate(() => ({
    sig: document.documentElement.dataset.sig,
    anim: getComputedStyle(document.querySelector(".paper-grid")!, "::before").animationName,
  }));
  expect(info.sig).toBe("skin");
  expect(info.anim).toBe("zorza-stars-in");
});

test("Zorza: fala barw przelatuje przez tło przy zapisie, a w spoczynku jest niewidoczna", async ({ page }) => {
  await open(page, "zorza");
  const layer = page.locator(".sig-layer");
  await expect(layer).toHaveCount(1);
  expect(await layer.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "save"));
  expect(await layer.evaluate((el) => getComputedStyle(el).animationName)).toBe("zorza-wave");
});

test("Matryca: linia skanu zjeżdża przy zapisie, a przy ograniczonym ruchu nie animuje się", async ({ page }) => {
  await open(page, "matrix");
  const layer = page.locator(".sig-layer");
  await expect(layer).toHaveCount(1);
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "save"));
  expect(await layer.evaluate((el) => getComputedStyle(el).animationName)).toBe("matrix-scan");

  await open(page, "matrix", "reduced");
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "save"));
  expect(await page.locator(".sig-layer").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

// Równe sygnatury (plan motywów, Faza 2): `.sig-layer` jest w każdym stylu; `::after` — zapis, `::before` — widok.
async function layerAnim(page: Page, pseudo: "::before" | "::after", sig: string) {
  await page.evaluate((s) => document.documentElement.setAttribute("data-sig", s), sig);
  return page.locator(".sig-layer").evaluate((el, p) => getComputedStyle(el, p).animationName, pseudo);
}

for (const [skin, pseudo, sig, name] of [
  ["zeszyt", "::after", "save", "zeszyt-stamp"],
  ["plan", "::after", "save", "plan-measure"],
  ["plan", "::before", "view", "plan-scan"],
  ["neon", "::after", "save", "neon-buzz"],
  ["neon", "::before", "view", "neon-brownout"],
  ["miedz", "::before", "view", "miedz-sheen"],
  ["hydraulika", "::before", "view", "hydro-flow-once"],
  ["kafle", "::after", "save", "kafle-set"],
  ["kafle", "::before", "view", "kafle-gloss"],
  ["tablica", "::after", "save", "tablica-check"],
  ["tablica", "::before", "view", "tablica-wipe"],
  ["warstwice", "::after", "save", "warstwice-benchmark"],
  ["warstwice", "::before", "view", "warstwice-boundary"],
  ["akwarela", "::after", "save", "akwarela-bloom"],
  ["akwarela", "::before", "view", "akwarela-wash"],
  ["wisnia", "::after", "save", "wisnia-drop"],
  ["wisnia", "::before", "view", "wisnia-breeze"],
  ["glebia", "::after", "save", "glebia-plankton"],
  ["glebia", "::before", "view", "glebia-shaft"],
  ["witraz", "::after", "save", "witraz-ray"],
  ["witraz", "::before", "view", "witraz-glint"],
] as const) {
  test(`${skin}: sygnał ${sig} odpala ${name}, a przy ograniczonym ruchu nic`, async ({ page }) => {
    await open(page, skin);
    await expect(page.locator(".sig-layer")).toHaveCount(1);
    expect(await layerAnim(page, pseudo, sig)).toBe(name);

    await open(page, skin, "reduced");
    expect(await layerAnim(page, pseudo, sig)).toBe("none");
  });
}

test("Zorza: fala zapisu naprawdę przelatuje przez ekran (nie zostaje poza nim)", async ({ page }) => {
  await open(page, "zorza");
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "save"));
  await page.waitForTimeout(900); // czas: próbka w połowie przelotu animacji
  const s = await page.locator(".sig-layer").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { opacity: Number(cs.opacity), transform: cs.transform };
  });
  expect(s.opacity).toBeGreaterThan(0.2);
  // Połowa przelotu: przesunięcie w poziomie mniejsze niż szerokość ekranu (nie -100%).
  const tx = Number(s.transform.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*([-\d.]+)/)?.[1] ?? "NaN");
  expect(Math.abs(tx)).toBeLessThan(await page.evaluate(() => window.innerWidth));
});

test("Hydraulika: kafel ma śrubki obejmy; Miedź: patyna tylko na starej notatce", async ({ page }) => {
  await open(page, "hydraulika");
  const title = `Hydro-obejma ${Date.now()}`;
  await page.getByText("Zapisz notatkę...").click();
  await page.getByPlaceholder("Tytuł").fill(title);
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  const card = page.getByRole("article", { name: title });
  expect(await card.evaluate((el) => getComputedStyle(el, "::after").backgroundImage)).toContain("radial-gradient");

  await open(page, "miedz");
  const fresh = page.getByRole("article", { name: title });
  expect(await fresh.getAttribute("data-aged")).toBeNull();
  await fresh.evaluate((el) => el.setAttribute("data-aged", "true"));
  expect(await fresh.evaluate((el) => getComputedStyle(el, "::after").boxShadow)).toContain("inset");
});

test("Dziś: sygnatura dnia w barwach stylu, ukryta przed czytnikiem ekranu", async ({ page }) => {
  for (const skin of ["zeszyt", "plan", "zorza", "hydraulika"]) {
    await open(page, skin);
    await page.goto("/dzis");
    const sig = page.locator("[data-day-sig]");
    await expect(sig).toHaveAttribute("data-day-sig", skin);
    await expect(sig).toHaveAttribute("aria-hidden", "true");
  }
  // Wiersz daty pod tytułem zostaje — to on podaje datę czytnikowi.
  await expect(page.getByRole("heading", { level: 1, name: "Dziś" })).toBeVisible();
});

test("Odblask: bez ruchu — sygnał zapisu nie uruchamia żadnej animacji, tło gładkie", async ({ page }) => {
  await open(page, "odblask");
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "save"));
  const s = await page.locator(".sig-layer").evaluate((el) => ({
    after: getComputedStyle(el, "::after").animationName,
    before: getComputedStyle(el, "::before").animationName,
  }));
  expect(s).toEqual({ after: "none", before: "none" });
  expect(await page.locator(".paper-grid").evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
});

// Plan 15 stylów (D7): ruchome tło nowych stylów rusza tylko transform, staje przy ukrytej karcie i przy ograniczonym ruchu.
test("Wiśnia: osiem płatków opada (wiosną dwanaście), a przy ograniczonym ruchu stoją rozrzucone", async ({ page }) => {
  await open(page, "wisnia");
  const petals = page.locator(".blossom-petal");
  // Płatki to leniwy fragment (`lazy` w PaperBackdrop) — pod obciążeniem montują się po `goto`.
  await expect(petals.first()).toBeAttached();
  const visible = () => petals.evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== "none").length);
  await page.evaluate(() => { document.documentElement.dataset.season = "winter"; });
  expect(await visible()).toBe(8);
  await page.evaluate(() => { document.documentElement.dataset.season = "spring"; });
  expect(await visible()).toBe(12);
  expect(await petals.first().evaluate((el) => getComputedStyle(el).animationName)).toBe("blossom-fall");

  await open(page, "wisnia", "reduced");
  const still = page.locator(".blossom-petal").first();
  await expect(still).toBeAttached();
  expect(await still.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  // Bez ruchu płatek stoi na swojej wysokości (`--y`), nie nad ekranem.
  expect(await still.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(0);
});

// Plan 15 stylów, 7.2: plama pory roku nie zasłania toni Głębi (`--paper-grid-base` jako najniższa warstwa).
test("Głębia: toń papieru zostaje pod plamą pory roku", async ({ page }) => {
  await open(page, "glebia");
  await page.evaluate(() => { document.documentElement.dataset.season = "summer"; });
  const bg = await page.locator(".paper-grid").evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(bg).toContain("radial-gradient");
  expect(bg).toMatch(/linear-gradient\((?!rgba\(0, 0, 0, 0\), rgba\(0, 0, 0, 0\))/);
});

for (const [skin, anim] of [["glebia", "glebia-caustics"], ["witraz", "witraz-light"]] as const) {
  test(`${skin}: ruchome tło (${anim}) staje przy ukrytej karcie i przy ograniczonym ruchu`, async ({ page }) => {
    await open(page, skin);
    const grid = page.locator(".paper-grid");
    expect(await grid.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe(anim);
    await page.evaluate(() => document.documentElement.setAttribute("data-hidden", ""));
    expect(await grid.evaluate((el) => getComputedStyle(el, "::after").animationPlayState)).toBe("paused");

    await open(page, skin, "reduced");
    expect(await page.locator(".paper-grid").evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");
  });
}

test("Nowe style: wzór tła jest w obu schematach i nie znika na telefonie", async ({ page }) => {
  for (const skin of ["warstwice", "akwarela", "wisnia", "glebia", "witraz"]) {
    for (const scheme of ["light", "dark"]) {
      await page.addInitScript(([s, sc]) => localStorage.setItem("kaczy.skinScheme.v1", JSON.stringify({ [s]: sc })), [skin, scheme] as const);
      await open(page, skin);
      const bg = await page.locator(".paper-grid").evaluate((el) => getComputedStyle(el, "::before").backgroundImage);
      expect(bg, `${skin} ${scheme}`).toContain("data:image/svg+xml");
    }
  }
});

test("Zorza: zmiana widoku — gwiazdy mrugają, a przy ograniczonym ruchu nic", async ({ page }) => {
  await open(page, "zorza");
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "view"));
  expect(await page.locator(".paper-grid").evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("zorza-twinkle");
  await open(page, "zorza", "reduced");
  await page.evaluate(() => document.documentElement.setAttribute("data-sig", "view"));
  expect(await page.locator(".paper-grid").evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("none");
});

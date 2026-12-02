import { expect, test, type Page } from "@playwright/test";
import { defaults, resolveColors, selectMode } from "../src/atlas/appearance";
import { folderVisual } from "../src/atlas/folder-color-v6";
import { contrast } from "../src/atlas/theme-color";
import { defaultFolderAppearance } from "../src/atlas/folder-appearance";
import { defaultPreferences } from "../src/library/preferences";
import { initialConfig } from "../src/fields-config";
import { chooseOption } from "./atlas-select";

const styles = ["onyx", "minimal", "tinted", "outline", "gradient"] as const;
test("vivid surfaces retain readable normal and secondary text at intensity and brightness boundaries", () => {
  for (const dark of [true, false]) {
    const c = resolveColors(
      selectMode(defaults, dark ? "dark" : "light"),
      dark,
    );
    for (const color of ["pink", "lavender", "blue", "violet", "green"])
      for (const intensity of [0, 100, 200])
        for (const brightness of [0, 100, 200]) {
          const v = folderVisual(
            { color, intensity, brightness },
            dark,
            c.surface,
            c.elevated,
            c.muted,
            c.text,
          );
          for (const bg of [
            v.tinted,
            ...(v.gradient.match(/#[a-f\d]{6}/gi) || []),
          ]) {
            expect(contrast(c.text, bg)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.muted, bg)).toBeGreaterThanOrEqual(4.5);
          }
          const onyx = folderVisual(
            { color, intensity, brightness, style: "onyx" },
            dark,
            c.surface,
            c.elevated,
            c.muted,
            c.text,
          );
          expect(contrast(onyx.iconColor, onyx.iconBg)).toBeGreaterThanOrEqual(
            4.5,
          );
        }
  }
});
async function setup(page: Page, mode: "dark" | "light" = "dark") {
  const folders = styles.map((style, i) => ({
    id: `stage1-${i}`,
    title: `${style} · Длинное название папки для проверки компоновки`,
    template_key: "interview_questions",
    description: "",
    config: initialConfig("interview_questions"),
    config_version: 1,
    training_config_version: 1,
    training_config: {},
    material_count: i + 1,
    due_count: 0,
    learning_count: 0,
    completed_count: 0,
    topics: [],
    selected_plan: null,
    created_at: `2026-01-0${i + 1}T00:00:00Z`,
    updated_at: "2026-01-01T00:00:00Z",
  }));
  await page.addInitScript(
    ({ folders, styles, defaults, defaultPreferences, appearance }) => {
      if (localStorage.getItem("stage1-seeded")) return;
      localStorage.setItem("stage1-seeded", "yes");
      localStorage.setItem(
        "knowledge:appearance:v1:stage1",
        JSON.stringify({
          ...defaults,
          libraryView: "compact",
          folderSaturation: 200,
        }),
      );
      localStorage.setItem(
        "knowledge:library-preferences:stage1",
        JSON.stringify({
          ...defaultPreferences,
          sort: "title-asc",
          categories: [
            { id: "base", name: "Base" },
            { id: "education", name: "Education" },
          ],
          folders: Object.fromEntries(
            folders.map((f, i) => [
              f.id,
              {
                categoryId: i < 3 ? "base" : "education",
                favorite: true,
                atlasAppearance: {
                  ...appearance,
                  style: styles[i],
                  color: ["pink", "lavender", "blue", "pink", "violet"][i],
                  intensity: 200,
                  standardOverrides: ["style", "intensity"],
                },
              },
            ]),
          ),
        }),
      );
    },
    {
      folders,
      styles,
      defaults: selectMode(defaults, mode),
      defaultPreferences: defaultPreferences(),
      appearance: defaultFolderAppearance("question"),
    },
  );
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { transport: "bearer" } });
    if (path.endsWith("/auth/browser/refresh"))
      return route.fulfill({
        json: {
          access_token: "fixture",
          user: { id: "stage1", nickname: "Stage 1", status: "active" },
        },
      });
    if (path.endsWith("/library"))
      return route.fulfill({
        json: {
          folders,
          totals: {
            folder_count: 5,
            material_count: 15,
            due_count: 0,
            learning_count: 0,
            completed_count: 0,
          },
        },
      });
    if (path.endsWith("/materials"))
      return route.fulfill({
        json: {
          items: [],
          total: 0,
          limit: 30,
          offset: 0,
          topics: [],
          plans: [],
          selected_plan: null,
        },
      });
    return route.fulfill({ status: 404, json: { error: "unhandled_fixture" } });
  });
  await page.goto("/");
  await expect(page.locator("[data-folder-card-id]")).toHaveCount(5);
}
async function customize(page: Page) {
  await page.locator(".folder-menu-trigger").first().click();
  await page.getByRole("button", { name: /^Customize / }).click();
  return page.getByRole("dialog", { name: "Оформление папки", exact: true });
}
test("opening searchable appearance dialog keeps keyboard closed and restores focus", async ({
  page,
}) => {
  await setup(page);
  const dialog = await customize(page);
  await expect(dialog.locator("h2")).toBeFocused();
  const input = dialog.getByRole("searchbox", { name: "Найти иконку" });
  await input.click();
  await input.fill("Код");
  await expect(
    dialog.getByRole("button", { name: "Иконка: Код", exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".folder-menu-trigger").first()).toBeFocused();
  await page.locator(".folder-menu-trigger").first().click();
  await page
    .getByRole("button", { name: "Настройки папки", exact: true })
    .click();
  const editor = page.getByRole("dialog", {
    name: "Редактировать папку",
    exact: true,
  });
  await expect(editor.locator("h2")).toBeFocused();
  await editor
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await expect(editor).not.toBeVisible();
  await expect(page.locator(".folder-menu-trigger").first()).toBeFocused();
});
test("sections animate removal and reflow; interrupted transitions leave only real cards", async ({
  page,
}, info) => {
  await setup(page);
  const removedSkin = await page
    .locator('[data-folder-card-id="stage1-4"] > a')
    .evaluate((n) => getComputedStyle(n).background);
  await page.evaluate(() => {
    const evidence = window as typeof window & {
      stage1Frames: { x: number; y: number; pairs: number; filter: string }[];
    };
    evidence.stage1Frames = [];
    document.addEventListener(
      "click",
      () => {
        const start = performance.now();
        const sample = () => {
          const card = document.querySelector<HTMLElement>(
            '[data-folder-card-id="stage1-1"]',
          )!;
          const r = card.getBoundingClientRect();
          evidence.stage1Frames.push({
            x: r.x,
            y: r.y,
            pairs: Number(
              document.querySelector<HTMLElement>(".folder-grid")?.dataset
                .gooeyPairs || 0,
            ),
            filter: getComputedStyle(card).filter,
          });
          if (performance.now() - start < 380) requestAnimationFrame(sample);
        };
        sample();
      },
      { once: true },
    );
  });
  await page.getByRole("button", { name: "Base", exact: true }).click();
  await expect(page.locator(".library-filter-ghost").first()).toBeAttached();
  expect(
    await page
      .locator(".library-filter-ghost .folder-style-gradient")
      .evaluate((n) => getComputedStyle(n).background),
  ).toBe(removedSkin);
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    /transitioning|settling/,
  );
  await page.waitForTimeout(400);
  const frames = await page.evaluate(
    () =>
      (
        window as typeof window & {
          stage1Frames: {
            x: number;
            y: number;
            pairs: number;
            filter: string;
          }[];
        }
      ).stage1Frames,
  );
  expect(
    new Set(frames.map((f) => `${Math.round(f.x)},${Math.round(f.y)}`)).size,
  ).toBeGreaterThan(2);
  expect(frames.some((f) => f.pairs > 0)).toBe(true);
  expect(frames.every((f) => f.filter === "none")).toBe(true);
  await info.attach("section-motion-frames", {
    body: JSON.stringify(frames),
    contentType: "application/json",
  });
  await page.getByRole("button", { name: "Education", exact: true }).click();
  await page.getByRole("button", { name: "Все", exact: true }).click();
  await expect(page.locator("[data-folder-card-id]")).toHaveCount(5);
  await expect(page.locator(".library-filter-ghost")).toHaveCount(0);
});
test("mobile service actions do not overlap icon or navigate, hold cancels on scroll", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.screenshot({
    path: info.outputPath("library.png"),
    fullPage: true,
  });
  const card = page.locator("[data-folder-card-id]").first();
  const icon = await card.locator(".folder-icon").boundingBox();
  for (const control of await card.locator(".folder-controls > *").all()) {
    const b = (await control.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(icon!.y);
  }
  await card.locator(".folder-bookmark").click();
  await expect(page).toHaveURL(/\/$/);
  const link = card.locator("a");
  const box = (await link.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20);
  await page.mouse.down();
  await expect(card).toHaveAttribute("data-pressing", "true");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 60);
  await expect(card).not.toHaveAttribute("data-pressing", "true");
  await page.mouse.up();
});

for (const [width, height] of [
  [320, 568],
  [360, 800],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1280, 800],
  [1440, 900],
]) {
  test(`appearance layout, full icon catalog and footer at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await setup(page);
    const heading = (await page
      .getByRole("heading", { name: "My library." })
      .boundingBox())!;
    const header = (await page.locator(".atlas-topbar").boundingBox())!;
    expect(heading.y).toBeGreaterThanOrEqual(header.y + header.height);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    for (const card of await page.locator("[data-folder-card-id]").all()) {
      const icon = (await card.locator(".folder-icon").boundingBox())!;
      for (const action of await card.locator(".folder-controls > *").all()) {
        const box = (await action.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(icon.y);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
    await page.screenshot({
      path: info.outputPath(`library-${width}.png`),
      fullPage: true,
    });
    const dialog = await customize(page);
    await expect(dialog.locator("h2")).toBeFocused();
    const last = dialog.getByRole("button", {
      name: "Иконка: Своя монограмма",
      exact: true,
    });
    await last.scrollIntoViewIfNeeded();
    const b = (await last.boundingBox())!;
    const foot = (await dialog.locator(".layer-foot").boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(foot.y);
    await last.click();
    const standard = dialog.getByRole("button", {
      name: "Стандартная иконка",
      exact: true,
    });
    await standard.scrollIntoViewIfNeeded();
    await standard.click();
    await expect(
      dialog.getByRole("button", { name: "Иконка: Код", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: info.outputPath(`dialog-${width}.png`) });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("Save, Cancel, reload and Home preserve the same appearance at mobile and desktop", async ({
  page,
}, info) => {
  await setup(page);
  let dialog = await customize(page);
  await dialog
    .getByRole("button", { name: "Дополнительно", exact: true })
    .click();
  await dialog.getByRole("button", { name: /^Tinted/ }).click();
  await dialog.getByLabel("HEX цвета папки", { exact: true }).fill("#d52ca4");
  await dialog.getByLabel("Цвет иконки", { exact: true }).fill("#7dceff");
  await dialog
    .getByRole("button", { name: "Иконка: Знания", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Сохранить оформление", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const card = page.locator('[data-folder-card-id="stage1-4"] > a');
  const skin = async () =>
    card.evaluate((n) => {
      const s = getComputedStyle(n);
      return {
        bg: s.backgroundImage,
        color: s.getPropertyValue("--folder-color"),
        icon: s.getPropertyValue("--folder-icon-color"),
        cls: n.className,
        glyph: n.querySelector(".folder-symbol")?.innerHTML,
      };
    });
  const saved = await skin();
  await page.reload();
  await expect(card).toBeVisible();
  expect(await skin()).toEqual(saved);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await skin()).toEqual(saved);
    await page.screenshot({
      path: info.outputPath(`saved-${width}.png`),
      fullPage: true,
    });
  }
  dialog = await customize(page);
  const preview = dialog.locator(
    ".folder-editor-preview .fidelity-folder-surface",
  );
  expect(
    await preview.evaluate((n) =>
      getComputedStyle(n).getPropertyValue("--folder-color"),
    ),
  ).toBe(saved.color);
  await dialog
    .getByRole("button", { name: "Цвет: Синий", exact: true })
    .click();
  page.once("dialog", (d) => d.accept());
  await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(await skin()).toEqual(saved);
  await page.getByRole("link", { name: "Главная", exact: true }).click();
  await expect(card).toBeVisible();
  expect(await skin()).toEqual(saved);
});

test("view, sort, section, reduced motion and safe global search focus", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Base", exact: true }).click();
  await expect(page.locator("[data-folder-card-id]")).toHaveCount(3);
  await page.getByRole("button", { name: "Список", exact: true }).click();
  await chooseOption(
    page.getByRole("combobox", { name: "Sort folders", exact: true }),
    "title-desc",
  );
  await expect(page).toHaveURL(/section=base/);
  await expect(page.locator("[data-folder-card-id]")).toHaveCount(3);
  expect(
    await page
      .locator("[data-folder-card-id]")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute("data-folder-card-id")),
      ),
  ).toEqual(["stage1-2", "stage1-0", "stage1-1"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Education", exact: true }).click();
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    "reduced-motion",
  );
  await expect(page.locator(".library-filter-ghost")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", {
    name: "Поиск по папкам",
    exact: true,
  });
  await expect(dialog.locator("h2")).toBeFocused();
  await dialog.getByRole("searchbox").click();
  await dialog.getByRole("searchbox").fill("onyx");
  await expect(dialog.getByRole("link")).toHaveCount(1);
  await page.keyboard.press("Escape");
  // Search inputs consume the first Escape to clear their native search text.
  if (await dialog.isVisible()) await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});

test("touch search opens without input focus; own-color press survives neither cancel nor release", async ({
  browser,
}, info) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await setup(page);
  await page.locator(".folder-menu-trigger").first().tap();
  await page.getByRole("button", { name: /^Customize / }).tap();
  const dialog = page.getByRole("dialog", {
    name: "Оформление папки",
    exact: true,
  });
  await expect(dialog.locator("h2")).toBeFocused();
  await dialog.getByRole("searchbox").tap();
  await expect(dialog.getByRole("searchbox")).toBeFocused();
  await dialog.getByRole("searchbox").fill("Знания");
  await expect(
    dialog.getByRole("button", { name: "Иконка: Знания", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).tap();
  await expect(dialog).not.toBeVisible();
  for (const id of ["stage1-0", "stage1-1", "stage1-2"]) {
    const card = page.locator(`[data-folder-card-id="${id}"]`);
    const link = card.locator("a");
    await link.scrollIntoViewIfNeeded();
    const before = await link.evaluate((n) => getComputedStyle(n).background);
    await link.dispatchEvent("pointerdown", {
      button: 0,
      pointerType: "touch",
      clientX: 50,
      clientY: 100,
    });
    await expect(card).toHaveAttribute("data-pressing", "true");
    await page.waitForTimeout(220);
    const effect = await link.evaluate((n) => {
      const s = getComputedStyle(n);
      return {
        bg: s.background,
        shadow: s.boxShadow,
        transform: s.transform,
        tone: s.getPropertyValue("--folder-color"),
        mark: s.getPropertyValue("--folder-mark-color"),
      };
    });
    expect(effect.bg).toBe(before);
    expect(effect.shadow).not.toBe("none");
    expect(effect.transform).toBe("matrix(1, 0, 0, 1, 0, -4)");
    await info.attach(`${id}-press`, {
      body: JSON.stringify(effect),
      contentType: "application/json",
    });
    await page.screenshot({ path: info.outputPath(`${id}-press.png`) });
    await link.dispatchEvent("pointercancel", { pointerType: "touch" });
    await expect(card).not.toHaveAttribute("data-pressing", "true");
  }
  await context.close();
});

test("global theme, accent, saturation and brightness persist without erasing folder overrides", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("link", { name: "Настройки", exact: true }).click();
  await page.getByRole("button", { name: /Светлая/, exact: false }).click();
  await page
    .getByRole("group", { name: "Акцентный цвет", exact: true })
    .getByRole("button")
    .nth(2)
    .click();
  await page.getByText("Стандарты существующих папок", { exact: true }).click();
  await page
    .getByRole("slider", { name: "Насыщенность стандарта", exact: true })
    .fill("175");
  await page
    .getByRole("slider", { name: "Яркость стандарта", exact: true })
    .fill("120");
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("knowledge:appearance:v1:stage1")!),
  );
  await page.reload();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("knowledge:appearance:v1:stage1")!),
    ),
  ).toEqual(saved);
  await page.getByRole("link", { name: "My library", exact: true }).click();
  const before = await page
    .locator('[data-folder-card-id="stage1-4"] > a')
    .evaluate((n) => ({
      cls: n.className,
      color: getComputedStyle(n).getPropertyValue("--folder-color"),
    }));
  await page.reload();
  const after = await page
    .locator('[data-folder-card-id="stage1-4"] > a')
    .evaluate((n) => ({
      cls: n.className,
      color: getComputedStyle(n).getPropertyValue("--folder-color"),
    }));
  expect(after).toEqual(before);
  expect(after.cls).toContain("folder-style-gradient");
});

for (const mode of ["dark", "light"] as const) {
  test(`all five ${mode} folder skins match their previews`, async ({
    page,
  }, info) => {
    await setup(page, mode);
    const sample = (node: Element) => {
      const s = getComputedStyle(node);
      return {
        background: s.background,
        tone: s.getPropertyValue("--folder-color"),
        icon: s.getPropertyValue("--folder-icon-color"),
      };
    };
    for (let i = 0; i < styles.length; i++) {
      const card = page.locator(`[data-folder-card-id="stage1-${i}"]`);
      const saved = await card.locator("a").evaluate(sample);
      const icon = await card.locator(".folder-symbol").evaluate((n) => {
        const s = getComputedStyle(n);
        const ctx = document.createElement("canvas").getContext("2d")!;
        const rgb = (color: string) => {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return (
            "#" +
            [...ctx.getImageData(0, 0, 1, 1).data]
              .slice(0, 3)
              .map((v) => v.toString(16).padStart(2, "0"))
              .join("")
          );
        };
        return { fg: rgb(s.color), bg: rgb(s.backgroundColor) };
      });
      expect(contrast(icon.fg, icon.bg)).toBeGreaterThanOrEqual(3);
      await card.locator(".folder-menu-trigger").click();
      await page.getByRole("button", { name: /^Customize / }).click();
      const dialog = page.getByRole("dialog");
      const preview = dialog.locator(
        ".folder-editor-preview .fidelity-folder-surface",
      );
      expect(await preview.evaluate(sample)).toEqual(saved);
      await dialog
        .getByRole("button", { name: "Close dialog", exact: true })
        .click();
      await expect(dialog).not.toBeVisible();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: info.outputPath(`five-styles-${mode}.png`),
      fullPage: true,
    });
  });
}

test("records consecutive FLIP and Gooey frames for visual acceptance", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  await page.screenshot({ path: info.outputPath("motion-00-all.png") });
  await page.getByRole("button", { name: "Base", exact: true }).click();
  for (let i = 1; i <= 3; i++) {
    await page.screenshot({
      path: info.outputPath(`motion-0${i}-base.png`),
      animations: "allow",
    });
  }
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    "idle",
  );
  await page.screenshot({
    path: info.outputPath("motion-04-base-settled.png"),
  });
  await page.getByRole("button", { name: "Education", exact: true }).click();
  await page.screenshot({
    path: info.outputPath("motion-05-education.png"),
    animations: "allow",
  });
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    "idle",
  );
  await page.screenshot({
    path: info.outputPath("motion-06-education-settled.png"),
  });
});

test("appearance footer and final icons remain reachable with a keyboard-sized viewport", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  const dialog = await customize(page);
  await dialog.getByRole("searchbox").click();
  for (const height of [480, 360]) {
    await page.setViewportSize({ width: 390, height });
    const last = dialog.getByRole("button", {
      name: "Иконка: Своя монограмма",
      exact: true,
    });
    await last.scrollIntoViewIfNeeded();
    const icon = (await last.boundingBox())!;
    const footer = (await dialog.locator(".layer-foot").boundingBox())!;
    expect(icon.y + icon.height).toBeLessThanOrEqual(footer.y);
    expect(footer.y + footer.height).toBeLessThanOrEqual(height);
    const standard = dialog.getByRole("button", {
      name: "Стандартная иконка",
      exact: true,
    });
    await standard.scrollIntoViewIfNeeded();
    const b = (await standard.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(footer.y);
    await page.screenshot({
      path: info.outputPath(`dialog-keyboard-${height}.png`),
    });
  }
});

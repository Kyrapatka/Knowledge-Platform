import { test, expect, type Page } from "@playwright/test";
import { initialConfig } from "../src/fields-config";

// Presentation tests deliberately use API fixtures; they do not prove persistence.
async function workspace(page: Page, userId = "atlas-a", count = 0) {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { transport: "bearer" } });
    if (path.endsWith("/auth/browser/refresh"))
      return route.fulfill({
        json: {
          access_token: "fixture",
          user: { id: userId, nickname: userId, status: "active" },
        },
      });
    if (path.endsWith("/auth/browser/logout"))
      return route.fulfill({ status: 204 });
    if (path.endsWith("/library"))
      return route.fulfill({
        json: {
          folders: Array.from({ length: count }, (_, n) => ({
            id: `atlas-folder-${n}`,
            title: `Atlas folder ${n}`,
            description: "Real DTO presentation fixture",
            template_key: "english_words",
            config: initialConfig("english_words"),
            config_version: 1,
            training_config: {
              default_algorithm_key: "english_basic",
              pool_size: 5,
            },
            training_config_version: 1,
            material_count: 12,
            due_count: 3,
            learning_count: 5,
            completed_count: 0,
            topics: [],
            selected_plan: null,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          })),
          totals: {
            folder_count: 0,
            material_count: 0,
            due_count: 0,
            learning_count: 0,
            completed_count: 0,
          },
        },
      });
    return route.fulfill({ status: 404, json: { error: "not_found" } });
  });
}

test("Atlas shell preserves production routes and has no demo operations", async ({
  page,
}) => {
  await workspace(page);
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Atlas — библиотека" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Training", exact: true }).click();
  await expect(page).toHaveURL(/\/training$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByText("UI-only · mock prototype", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Поиск по материалам" }),
  ).toHaveCount(0);
});

test("palettes survive reload, isolate accounts and reset on logout", async ({
  page,
}) => {
  await workspace(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Тайга", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "taiga");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "taiga");
  await page
    .getByRole("navigation", { name: "Разделы настроек", exact: true })
    .getByRole("button", { name: "Общие", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Sign out", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "onyx");
  await page.unroute("**/api/v1/**");
  await workspace(page, "atlas-b");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Внешний вид" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "onyx");
});

test("mobile navigation closes with Escape and restores trigger focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await workspace(page);
  await page.goto("/");
  const trigger = page.getByRole("button", {
    name: "Открыть меню",
    exact: true,
  });
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole("link", { name: "Training", exact: true }).click();
  await expect(page).toHaveURL(/\/training$/);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
});

test("appearance handles unavailable storage and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error("unavailable");
    };
  });
  await workspace(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Белая", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "white");
  await expect(page.getByRole("alert")).toContainText("сохранить");
  expect(
    await page
      .locator(".atlas-content")
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
});

test("donor folder icon dropdown morph preserves keyboard choice and focus", async ({
  page,
}) => {
  await workspace(page);
  await page.goto("/settings");
  const accent = page.getByRole("combobox", {
    name: "Иконки папок",
    exact: true,
  });
  await accent.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("listbox", { name: "Варианты" })).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  expect(
    await page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("knowledge:appearance:v1:atlas-a") || "{}",
        ).folderIcons,
    ),
  ).toBe("outline");
  await expect(accent).toBeFocused();
  await accent.click();
  await page.keyboard.press("Escape");
  await expect(accent).toHaveAttribute("aria-expanded", "false");
  await expect(accent).toBeFocused();
});

test("library grid/list preserves card identity, selection and server state", async ({
  page,
}) => {
  await workspace(page, "atlas-a", 3);
  const writes: string[] = [];
  page.on("request", (r) => {
    if (
      r.url().includes("/api/") &&
      r.method() !== "GET" &&
      !r.url().includes("/auth/")
    )
      writes.push(r.url());
  });
  await page.goto("/");
  const card = page.locator(".folder-card").first();
  await card.evaluate((el) => el.setAttribute("data-identity-proof", "kept"));
  await page.getByLabel("Select Atlas folder 0", { exact: true }).check();
  await page.getByRole("button", { name: "Список", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Список", exact: true }),
  ).toBeFocused();
  await expect(page.locator(".library-navigation-root")).toHaveAttribute(
    "data-library-view",
    "list",
  );
  await expect(card).toHaveAttribute("data-identity-proof", "kept");
  await expect(
    page.getByLabel("Select Atlas folder 0", { exact: true }),
  ).toBeChecked();
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    /idle|complete|settled/,
  );
  await page.getByRole("button", { name: "Сетка", exact: true }).click();
  await expect(card).toHaveAttribute("data-identity-proof", "kept");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Список", exact: true }).click();
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    "reduced-motion",
  );
  expect(writes).toEqual([]);
  await page.screenshot({
    path: "test-results/atlas-library-list.png",
    fullPage: true,
  });
});

test("library list fits mobile and tablet with touch controls reachable", async ({
  page,
}) => {
  await workspace(page, "atlas-a", 3);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Список", exact: true }).click();
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(
      page.getByLabel("Select Atlas folder 0", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/atlas-library-list-${width}.png`,
      fullPage: true,
    });
  }
});

for (const width of [320, 375, 420, 768, 1024, 1440]) {
  test(`Atlas settings fit ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await workspace(page);
    await page.goto("/settings");
    await expect(
      page.getByRole("heading", { name: "Внешний вид" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/atlas-settings-${width}.png`,
      fullPage: true,
    });
  });
}

import { test, expect, type Page } from "@playwright/test";
import { initialConfig } from "../src/fields-config";
import { defaultPreferences } from "../src/library/preferences";
import { chooseOption } from "./atlas-select";
test.use({ video: "on" });
async function libraryAction(page: Page, name: string) {
  await page
    .getByRole("button", {
      name: "Дополнительные действия библиотеки",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name, exact: true }).click();
}
async function openMaterial(page: Page) {
  await page
    .locator(".material-row-open")
    .filter({ hasText: "What is atomicity" })
    .click();
  await page
    .locator('[data-testid="material-preview"]')
    .getByRole("button", { name: "Открыть", exact: true })
    .click();
}
const key = "knowledge:library-preferences:library-ui";
const description =
  "Goal:\nExplain the project.\n\nMaterials:\nhttps://example.com/guide\nhttp://example.com/practice\n<script>window.libraryXss=true</script>\n<img src=x onerror=window.libraryXss=true>\n[bad](javascript:alert(1))";
function fixtures(count = 3) {
  return Array.from({ length: count }, (_, i) => ({
    id: `f${i}`,
    title: `Collection ${String(i).padStart(2, "0")}`,
    description,
    template_key: "interview_questions",
    config: initialConfig("interview_questions"),
    config_version: 1,
    training_config: {
      default_algorithm_key: "interview_long_term",
      pool_size: 5,
    },
    training_config_version: 1,
    material_count: i + 1,
    due_count: 0,
    learning_count: 0,
    completed_count: 0,
    topics: [],
    selected_plan: null,
    created_at: `2026-01-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`,
    updated_at: "2026-01-01T00:00:00Z",
  }));
}
const material = {
  id: "question",
  folder_id: "f0",
  values: {
    question: "What is atomicity?",
    answer: "All changes commit together.",
    short_answer: "All or nothing.",
  },
  metadata: { topic: "Transactions" },
  difficulty: "hard",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  progress: null,
};
async function mockLibrary(page: Page, count = 3, expired = false) {
  const folders = fixtures(count);
  let refreshes = 0,
    libraryCalls = 0;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { transport: "bearer" } });
    if (path.endsWith("/auth/browser/refresh")) {
      refreshes++;
      return route.fulfill({
        json: {
          access_token: "fixture",
          user: { id: "library-ui", nickname: "Library UI", status: "active" },
        },
      });
    }
    if (path.endsWith("/library")) {
      libraryCalls++;
      if (expired && libraryCalls === 1)
        return route.fulfill({ status: 401, json: { error: "unauthorized" } });
      return route.fulfill({
        json: {
          folders,
          totals: {
            folder_count: folders.length,
            material_count: count,
            due_count: 0,
            learning_count: 0,
            completed_count: 0,
          },
        },
      });
    }
    if (path.endsWith("/materials/question"))
      return route.fulfill({ json: material });
    if (path.endsWith("/materials"))
      return route.fulfill({
        json: {
          items: Array.from(
            {
              length: new URL(route.request().url()).searchParams.get("q")
                ? 7
                : 30,
            },
            (_, i) => ({
              ...material,
              id: `m${i}`,
              values: { ...material.values, question: `Question ${i}` },
            }),
          ),
          total: new URL(route.request().url()).searchParams.get("q") ? 7 : 30,
          limit: 30,
          offset: 0,
          topics: [],
          plans: [],
          selected_plan: null,
        },
      });
    return route.fulfill({
      status: 404,
      json: { error: "fixture_route_missing" },
    });
  });
  return { folders, refreshes: () => refreshes };
}
async function preferences(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
}
for (const width of [320, 360, 390, 430, 1280])
  test(`material selection and toolbar ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await mockLibrary(page);
    await page.goto("/folders/f0");
    const boxes = page.locator(".material-row-checkbox");
    await expect(boxes).toHaveCount(30);
    await expect(
      page.getByRole("button", { name: "Train folder", exact: true }),
    ).toHaveCSS("background-color", "rgb(64, 216, 121)");
    await page.screenshot({
      path: info.outputPath("folder.png"),
      fullPage: true,
    });
    await expect(boxes.first()).toBeVisible();
    await boxes.first().check();
    const bulk = page.getByRole("region", { name: "Material bulk actions" });
    await expect(bulk).toContainText("1 selected");
    await page.screenshot({ path: info.outputPath("selected-one.png") });
    await expect(page.locator('[data-testid="material-preview"]')).toHaveCount(
      0,
    );
    await page
      .getByRole("button", { name: "Скрыть выделение", exact: true })
      .click();
    await expect(boxes.first()).toBeHidden();
    await expect(bulk).toHaveCount(0);
    await page
      .getByRole("button", { name: "Показать выделение", exact: true })
      .click();
    await expect(boxes.first()).not.toBeChecked();
    await page.getByLabel("Выбрать все найденные материалы").check();
    await expect(bulk).toContainText("30 selected");
    await page.screenshot({ path: info.outputPath("selected-thirty.png") });
    await page
      .getByRole("button", { name: "Подробная таблица", exact: true })
      .click();
    await expect(bulk).toContainText("30 selected");
    await page.getByPlaceholder("Поиск по материалам…").fill("Question");
    await expect(boxes).toHaveCount(7);
    await expect(bulk).toHaveCount(0);
    await page.getByLabel("Выбрать все найденные материалы").check();
    await expect(bulk).toContainText("7 selected");
    await page.screenshot({
      path: info.outputPath("filtered.png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const sorted = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname.endsWith("/materials") &&
        url.searchParams.get("sort") === "question"
      );
    });
    await chooseOption(
      page.getByRole("combobox", { name: "Sort materials", exact: true }),
      "question",
    );
    await (await sorted).finished();
    await expect(bulk).toHaveCount(0);
    await expect(
      page.getByRole("combobox", { name: "Progress plan", exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Закладка: Question 0", exact: true }),
    ).toBeDisabled();
    await page
      .getByRole("button", {
        name: "Действия материала: Question 0",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("button", { name: "Редактировать материал", exact: true }),
    ).toBeVisible();
  });

import { test, expect, type Page } from "@playwright/test";
import { initialConfig } from "../src/fields-config";
import { defaultPreferences } from "../src/library/preferences";
import { chooseOption } from "./atlas-select";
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
          items: [material],
          total: 1,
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
test("folder description preserves safe links, line breaks and rejects executable markup", async ({
  page,
}) => {
  await mockLibrary(page);
  await page.goto("/folders/f0");
  const desc = page.locator(".folder-description-text");
  await expect(
    desc.getByRole("link", { name: "https://example.com/guide", exact: true }),
  ).toHaveAttribute("target", "_blank");
  await expect(
    desc.getByRole("link", {
      name: "http://example.com/practice",
      exact: true,
    }),
  ).toHaveAttribute("rel", "noopener noreferrer");
  await expect(desc).toContainText("Goal:\nExplain the project.");
  await expect(desc.locator('a[href^="javascript:"],script,img')).toHaveCount(
    0,
  );
  expect(await page.evaluate(() => "libraryXss" in window)).toBe(false);
});
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}
for (const width of [360, 390, 430, 1280]) {
  test(`Library organization and dialogs at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await mockLibrary(page, 50);
    await page.goto("/");
    await expect(page.locator(".folder-card")).toHaveCount(50);
    await noOverflow(page);
    await page
      .getByRole("button", { name: "Создать секцию", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Section name").fill("Interview practice");
    await dialog
      .getByRole("button", { name: "Save section", exact: true })
      .click();
    await page
      .locator('[data-folder-card-id="f0"] .folder-menu-trigger')
      .click();
    await page
      .getByRole("button", { name: "Customize Collection 00", exact: true })
      .click();
    await chooseOption(
      dialog.getByRole("combobox", { name: "Folder section", exact: true }),
      { label: "Interview practice" },
    );
    await dialog
      .getByRole("button", { name: "Цвет: Синий", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Иконка: Знания", exact: true })
      .click();
    await noOverflow(page);
    await page.screenshot({ path: info.outputPath(`customize-${width}.png`) });
    await dialog
      .getByRole("button", { name: "Сохранить оформление", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Favorite Collection 00", exact: true })
      .click();
    await page.reload();
    const card = page.locator('[data-folder-card-id="f0"]');
    expect((await preferences(page)).folders.f0.atlasAppearance.color).toBe(
      "blue",
    );
    await expect(
      card.getByRole("button", {
        name: "Unfavorite Collection 00",
        exact: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect((await preferences(page)).folders.f0.atlasAppearance.icon).toBe(
      "brain",
    );
    await page.getByLabel("Filter folders").fill("INTERVIEW PRACTICE");
    await expect(page.locator(".folder-card")).toHaveCount(1);
    await libraryAction(page, "Управление секциями");
    await expect(page.locator(".folder-card")).toHaveCount(0);
    await page.getByRole("link", { name: /Interview practice/ }).click();
    await expect(page).toHaveURL(/\/sections\//);
    await expect(page.locator(".folder-card")).toHaveCount(1);
    await page.getByLabel("Filter folders").fill("absent");
    await expect(page.locator(".folder-card")).toHaveCount(0);
    await page.getByLabel("Filter folders").fill("");
    await libraryAction(page, "Управление секциями");
    await page
      .getByRole("button", { name: "Edit section Interview practice" })
      .click();
    await dialog.getByLabel("Section name").fill("Renamed");
    await dialog.getByRole("button", { name: "Save section" }).click();
    await page.getByRole("button", { name: "Edit section Renamed" }).click();
    await dialog
      .getByRole("button", { name: "Delete section", exact: true })
      .click();
    await dialog
      .getByRole("button", { name: "Confirm delete section" })
      .click();
    await libraryAction(page, "Все папки");
    await expect(page.locator(".folder-card")).toHaveCount(50);
    await page
      .getByRole("button", { name: "Unfavorite Collection 00", exact: true })
      .click();
    expect((await preferences(page)).folders.f0.favorite).toBe(false);
    await page
      .getByRole("link", { name: "Collection 00", exact: true })
      .click();
    const desc = page.locator(".folder-description-text");
    await expect(
      desc.getByRole("link", {
        name: "https://example.com/guide",
        exact: true,
      }),
    ).toHaveAttribute("target", "_blank");
    await expect(
      desc.getByRole("link", {
        name: "http://example.com/practice",
        exact: true,
      }),
    ).toHaveAttribute("rel", "noopener noreferrer");
    await expect(desc).toContainText("Goal:\nExplain the project.");
    await expect(desc.locator("p").first()).toHaveCSS(
      "white-space",
      "pre-wrap",
    );
    expect(await page.evaluate(() => "libraryXss" in window)).toBe(false);
    await expect(desc.locator('a[href^="javascript:"],script,img')).toHaveCount(
      0,
    );
    await openMaterial(page);
    await dialog
      .getByRole("button", { name: "Copy question", exact: true })
      .click();
    await dialog.getByLabel("Search copy folders").fill("collection 01");
    await dialog.locator(".copy-target").click();
    await noOverflow(page);
    await expect(
      dialog.getByRole("button", { name: "Copy question", exact: true }),
    ).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: "Copy question", exact: true }),
    ).toHaveCount(0);
    await expect(
      page
        .locator('[data-testid="material-preview"]')
        .getByRole("button", { name: "Открыть", exact: true }),
    ).toBeFocused();
    await page.screenshot({ path: info.outputPath(`folder-${width}.png`) });
    expect(errors).toEqual([]);
  });
}

test("Library recently used, folder navigation, Back scroll and auth refresh retry", async ({
  page,
}) => {
  const fixture = await mockLibrary(page, 24, true);
  await page.goto("/");
  await expect(page.locator(".folder-card")).toHaveCount(24);
  expect(fixture.refreshes()).toBe(2);
  expect((await preferences(page)).folders).toEqual({});
  await page
    .getByRole("button", {
      name: "Дополнительные действия библиотеки",
      exact: true,
    })
    .click();
  await page.getByLabel("Сначала избранные", { exact: true }).uncheck();
  await page.keyboard.press("Escape");
  await page
    .getByRole("link", { name: "Collection 00", exact: true })
    .scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(100);
  await page.getByRole("link", { name: "Collection 00", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Collection 00", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page.locator(".folder-card").first()).toContainText(
    "Collection 00",
  );
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.getByRole("link", { name: "Collection 01", exact: true }).click();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page.locator(".folder-card").first()).toContainText(
    "Collection 01",
  );
});

test("Copy dialog default, one-off target, conflict, explicit duplicate and mutation guard", async ({
  page,
}) => {
  await mockLibrary(page);
  await page.addInitScript(
    ({ key, p }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(p));
    },
    { key, p: { ...defaultPreferences(), defaultCopyFolderId: "f1" } },
  );
  const bodies: unknown[] = [];
  await page.route("**/interview/questions/question/copy", async (route) => {
    const body = route.request().postDataJSON();
    bodies.push(body);
    if (!body.allow_duplicate)
      return route.fulfill({
        status: 409,
        json: {
          error: "duplicate_question",
          existing_material_id: "question",
          folder_id: body.target_folder_id,
        },
      });
    await new Promise((resolve) => setTimeout(resolve, 200));
    return route.fulfill({
      status: 201,
      json: { material_id: "copy", folder_id: body.target_folder_id },
    });
  });
  await page.goto("/folders/f0");
  const dialog = page.getByRole("dialog");
  async function open() {
    await openMaterial(page);
    await dialog
      .getByRole("button", { name: "Copy question", exact: true })
      .click();
  }
  await open();
  await expect(dialog.getByRole("status")).toHaveText(
    "Selected: Collection 01",
  );
  expect(bodies).toHaveLength(0);
  await dialog
    .locator(".copy-target")
    .filter({ hasText: "Collection 02" })
    .click();
  await dialog
    .getByRole("button", { name: "Copy question", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("already exists");
  await dialog.getByRole("button", { name: "Create another copy" }).dblclick();
  await expect(dialog).not.toBeVisible();
  expect(bodies).toEqual([
    { target_folder_id: "f2", allow_duplicate: false },
    { target_folder_id: "f2", allow_duplicate: true },
  ]);
  expect((await preferences(page)).defaultCopyFolderId).toBe("f1");
  await open();
  await dialog
    .getByRole("button", { name: "Copy question", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Open existing" }).click();
  await expect(page).toHaveURL(/folders\/f1\?material=question/);
  await expect(
    dialog.getByRole("heading", { name: "Material details", exact: true }),
  ).toBeVisible();
});

test("Corrupt preferences recover; copy error re-enables submit", async ({
  page,
}) => {
  await mockLibrary(page);
  await page.addInitScript((key) => localStorage.setItem(key, "{broken"), key);
  await page.goto("/");
  await expect(page.locator(".folder-card")).toHaveCount(3);
  expect((await preferences(page)).defaultCopyFolderId).toBeNull();
  await page.route("**/interview/questions/question/copy", (route) =>
    route.fulfill({ status: 500, json: { error: "internal_error" } }),
  );
  await page.getByRole("link", { name: "Collection 00", exact: true }).click();
  await openMaterial(page);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Copy question", exact: true })
    .click();
  await dialog.locator(".copy-target").first().click();
  await dialog
    .getByRole("button", { name: "Copy question", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("Something went wrong");
  await expect(
    dialog.getByRole("button", { name: "Copy question", exact: true }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).not.toBeVisible();
});

test("Deleted default target is pruned before opening Copy", async ({
  page,
}) => {
  await mockLibrary(page);
  await page.addInitScript(
    ({ key, p }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify(p));
    },
    {
      key,
      p: {
        ...defaultPreferences(),
        defaultCopyFolderId: "deleted",
        recentCopyTargets: ["deleted", "f1"],
      },
    },
  );
  await page.goto("/folders/f0");
  await openMaterial(page);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Copy question", exact: true })
    .click();
  await expect(dialog.getByRole("status")).toHaveText(
    "Choose a target folder.",
  );
  expect((await preferences(page)).defaultCopyFolderId).toBeNull();
  expect((await preferences(page)).recentCopyTargets).toEqual(["f1"]);
});

for (const width of [360, 390, 430]) {
  test(`Mobile long category header and 100 folders (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockLibrary(page, 100);
    const name =
      "Interview preparation and very long category title for mobile";
    const p = {
      ...defaultPreferences(),
      categories: [{ id: "long", name, collapsed: false }],
      folders: { f0: { categoryId: "long", favorite: true } },
    };
    await page.addInitScript(
      ({ key, p }) => {
        if (!localStorage.getItem(key))
          localStorage.setItem(key, JSON.stringify(p));
      },
      { key, p },
    );
    await page.goto("/");
    await expect(page.locator(".folder-card")).toHaveCount(100);
    await noOverflow(page);
    await libraryAction(page, "Управление секциями");
    await expect(page.locator(".folder-card")).toHaveCount(0);
    const link = page.getByRole("link", { name: new RegExp("^" + name) });
    await expect(link.locator("strong")).toHaveCSS("text-overflow", "ellipsis");
    await expect(link.locator("strong")).toHaveCSS("white-space", "nowrap");
    await link.focus();
    await link.press("Enter");
    await expect(
      page.getByRole("button", { name, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".folder-card")).toHaveCount(1);
    await noOverflow(page);
    await page
      .getByRole("button", { name: `Управление секцией ${name}`, exact: true })
      .click();
    await chooseOption(page.getByLabel("Section icon"), "brain");
    await chooseOption(page.getByLabel("Section color"), "purple");
    await page
      .getByRole("button", { name: "Save section", exact: true })
      .click();
    await page.reload();
    expect((await preferences(page)).categories[0]).toMatchObject({
      icon: "brain",
      color: "purple",
    });
    await page
      .getByRole("button", { name: `Управление секцией ${name}`, exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", {
        name: `Управление секцией ${name}`,
        exact: true,
      }),
    ).toBeFocused();
    await libraryAction(page, "Управление секциями");
    await noOverflow(page);
  });
}

for (const width of [390, 1440]) {
  test(`Folder bulk visible selection, section, appearance and delete confirmation ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const { folders } = await mockLibrary(page, 24);
    let deletes = 0;
    await page.route("**/api/v1/folders/*", async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      deletes++;
      const id = new URL(route.request().url()).pathname.split("/").at(-1);
      const index = folders.findIndex((f) => f.id === id);
      if (index >= 0) folders.splice(index, 1);
      await route.fulfill({ status: 204 });
    });
    await page.goto("/");
    await page
      .getByRole("button", { name: "Создать секцию", exact: true })
      .click();
    await page.getByLabel("Section name").fill("Bulk group");
    await page
      .getByRole("button", { name: "Save section", exact: true })
      .click();
    await page.getByLabel("Filter folders").fill("Collection 0");
    await libraryAction(page, "Выделить все показанные");
    const toolbar = page.getByRole("region", { name: "Folder bulk actions" });
    await expect(toolbar).toContainText("Выбрано: 10");
    await toolbar
      .getByRole("button", { name: "Move to section", exact: true })
      .click();
    await chooseOption(page.getByLabel("Target section"), {
      label: "Bulk group",
    });
    await page
      .getByRole("button", { name: "Apply to selected", exact: true })
      .click();
    expect(
      Object.values((await preferences(page)).folders).filter(
        (f: any) => f.categoryId,
      ),
    ).toHaveLength(10);
    await libraryAction(page, "Выделить все показанные");
    const action = async (name: string, value: string) => {
      if (["favorite", "customize"].includes(value))
        await chooseOption(
          toolbar.getByRole("combobox", {
            name: "More folder actions",
            exact: true,
          }),
          value,
        );
      else await toolbar.getByRole("button", { name, exact: true }).click();
    };
    await action("Favorite", "favorite");
    expect(
      Object.values((await preferences(page)).folders).filter(
        (f: any) => f.favorite,
      ),
    ).toHaveLength(10);
    await libraryAction(page, "Выделить все показанные");
    await action("Customize", "customize");
    await chooseOption(page.getByLabel("Bulk folder color"), "cyan");
    await chooseOption(page.getByLabel("Bulk folder icon"), "database");
    await page
      .getByRole("button", { name: "Apply to selected", exact: true })
      .click();
    expect((await preferences(page)).folders.f0).toMatchObject({
      color: "cyan",
      icon: "database",
      favorite: true,
    });
    await libraryAction(page, "Выделить все показанные");
    await toolbar.getByRole("button", { name: "Train", exact: true }).click();
    await expect(
      page.getByRole("dialog", { name: "Настройки тренировки", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("group", { name: "Папки тренировки", exact: true })
        .getByRole("checkbox", { checked: true }),
    ).toHaveCount(10);
    await page.keyboard.press("Escape");
    await action("Delete", "delete");
    expect(deletes).toBe(0);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(deletes).toBe(0);
    await action("Delete", "delete");
    await page
      .getByRole("button", { name: "Confirm delete folders", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(deletes).toBe(10);
    await page.getByLabel("Filter folders").fill("");
    await expect(page.locator(".folder-card")).toHaveCount(14);
    await noOverflow(page);
  });
}

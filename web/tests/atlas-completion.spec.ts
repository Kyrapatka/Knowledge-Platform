import { test, expect, type Page } from "@playwright/test";
test.use({ video: "on" });

test("folder save sends one real create command for repeated submit events", async ({
  page,
}) => {
  await seed(page);
  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Folder name", exact: true })
    .fill("Single submit collection");
  const commands: string[] = [];
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      new URL(r.url()).pathname === "/api/v1/folders"
    )
      commands.push(r.postData() || "");
  });
  await dialog.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(dialog).not.toBeVisible();
  expect(commands).toHaveLength(1);
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Single submit collection", exact: true }),
  ).toHaveCount(1);
  await page
    .getByRole("link", { name: "Single submit collection", exact: true })
    .click();
  await page.getByRole("button", { name: "Add material", exact: true }).click();
  await dialog
    .getByRole("textbox", { name: "Foreign", exact: true })
    .fill("single");
  await dialog
    .getByRole("textbox", { name: "Native", exact: true })
    .fill("один");
  const materialCommands: string[] = [];
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      /\/folders\/[^/]+\/materials$/.test(new URL(r.url()).pathname)
    )
      materialCommands.push(r.postData() || "");
  });
  await dialog.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(dialog).not.toBeVisible();
  expect(materialCommands).toHaveLength(1);
  await page.reload();
  await expect(page.locator(".material-row")).toHaveCount(1);
});

async function seed(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  const login = await page.evaluate(async () => {
    const r = await fetch("/api/v1/auth/browser/register", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname:
          `at${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(
            0,
            16,
          ),
        password: "AtlasComplete2026!",
      }),
    });
    if (!r.ok) throw new Error(`registration ${r.status}`);
    return r.json();
  });
  const headers = { Authorization: `Bearer ${login.access_token}` };
  const f = await page.request.post("/api/v1/folders", {
    headers,
    data: {
      title: "Atlas real collection",
      description: "Production-backed collection",
      template_key: "english_words",
    },
  });
  expect(f.status()).toBe(201);
  const folder = await f.json();
  const m = await page.request.post(`/api/v1/folders/${folder.id}/materials`, {
    headers,
    data: {
      values: {
        foreign: "evidence",
        native: "доказательство",
        example: "Evidence supports this result.",
      },
      metadata: { topic: "Verification" },
      difficulty: "easy",
    },
  });
  expect(m.status()).toBe(201);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  return { folder, headers, material: await m.json() };
}

test.describe("spatial transitions", () => {
  test("folder navigation carries the same icon into its workspace and respects reduced motion", async ({
    page,
  }, info) => {
    const { folder } = await seed(page);
    await page.evaluate(() => {
      const native = document.startViewTransition.bind(document);
      (window as Window & { spatialStarts?: number }).spatialStarts = 0;
      document.startViewTransition = ((...args: Parameters<typeof native>) => {
        (window as Window & { spatialStarts: number }).spatialStarts++;
        return native(...args);
      }) as typeof native;
    });
    await page.getByRole("link", { name: folder.title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/folders/${folder.id}$`));
    await expect(page.locator(".material-row")).toHaveCount(1);
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as Window & { spatialStarts: number }).spatialStarts,
        ),
      )
      .toBe(1);
    await page.getByRole("link", { name: "Back to library" }).click();
    await expect(
      page.getByRole("link", { name: folder.title, exact: true }),
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as Window & { spatialStarts: number }).spatialStarts,
        ),
      )
      .toBe(2);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.querySelectorAll('[style*="view-transition-name"]').length,
        ),
      )
      .toBe(0);
    await page.screenshot({
      path: info.outputPath("folder-navigation.png"),
      fullPage: true,
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("link", { name: folder.title, exact: true }).click();
    await expect(page.locator(".material-row")).toHaveCount(1);
    expect(
      await page.evaluate(
        () => (window as Window & { spatialStarts: number }).spatialStarts,
      ),
    ).toBe(2);
  });
});

test("light theme keeps material text and editor labels readable", async ({
  page,
}, info) => {
  const { folder } = await seed(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Белая", exact: true }).click();
  await page.goto(`/folders/${folder.id}`);
  await expect(page.locator(".material-row")).toHaveCount(1);
  const contrast = await page
    .locator(".material-row-open strong")
    .evaluate((el) => {
      const lum = (color: string) => {
        const [r, g, b] = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number)
          .map((v) => {
            const s = v / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const a = lum(getComputedStyle(el).color);
      let background = el.parentElement;
      while (
        background &&
        getComputedStyle(background).backgroundColor === "rgba(0, 0, 0, 0)"
      )
        background = background.parentElement;
      const b = lum(
        background
          ? getComputedStyle(background).backgroundColor
          : "rgb(255, 255, 255)",
      );
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await page.locator(".material-row-open").click();
  await page
    .getByRole("complementary", { name: "Material preview", exact: true })
    .getByRole("button", { name: "Редактировать", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Native", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("material-editor-light.png"),
    fullPage: true,
  });
});

test("Atlas real screens fit six viewports without console errors", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  const { folder } = await seed(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [320, 375, 420, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, route, ready] of [
      ["library", "/", "My library."],
      ["materials", `/folders/${folder.id}`, "Atlas real collection"],
      ["home", "/home", "Каждый ответ — шаг вперёд"],
      ["statistics", "/statistics", "Статистика"],
      ["settings", "/settings", "Настройки"],
    ] as const) {
      await page.goto(route);
      await expect(
        page.getByRole("heading", { name: ready, exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${name} overflow at ${width}`,
      ).toBe(true);
      await page.screenshot({
        path: info.outputPath(`${name}-${width}.png`),
        fullPage: true,
      });
    }
  }
  expect(errors).toEqual([]);
});

test("complete Atlas settings secondary navigation and real preview", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/settings");
  await expect(
    page.getByRole("navigation", { name: "Разделы настроек" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Внешний вид", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Предпросмотр оформления" }),
  ).toContainText("доказательство");
  await expect(page.getByLabel("Яркость папок", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Общие", exact: true }).click();
  await expect(
    page.getByText("Europe/Moscow", { exact: false }).first(),
  ).toBeVisible();
});

test("material workspace editor keeps full server DTO after reload", async ({
  page,
}) => {
  const { folder, material, headers } = await seed(page);
  await page.goto(`/folders/${folder.id}`);
  await page
    .getByRole("button", { name: "Подробная таблица", exact: true })
    .click();
  await page.locator(".material-row-open").click();
  await expect(
    page.getByRole("complementary", { name: "Material preview" }),
  ).toContainText("доказательство");
  await page
    .getByRole("complementary", { name: "Material preview", exact: true })
    .getByRole("button", { name: "Редактировать", exact: true })
    .click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByLabel("Foreign", { exact: true })).toHaveValue(
    "evidence",
  );
  await expect(editor.getByLabel("Example", { exact: true })).toHaveValue(
    "Evidence supports this result.",
  );
  await editor
    .getByRole("textbox", { name: "Native", exact: true })
    .fill("проверенное доказательство");
  await editor
    .getByRole("button", { name: "Save material", exact: true })
    .click();
  await expect(editor).not.toBeVisible();
  const stored = await page.request.get(
    `/api/v1/folders/${folder.id}/materials/${material.id}`,
    { headers },
  );
  expect(stored.status()).toBe(200);
  const dto = await stored.json();
  expect(dto.values.native).toBe("проверенное доказательство");
  expect(dto.values.foreign).toBe("evidence");
  expect(dto.values.example).toBe("Evidence supports this result.");
  await page.reload();
  await expect(page.locator(".material-row-open")).toContainText("evidence");
});

test("Home and statistics use real read models and keep root library", async ({
  page,
}) => {
  const { headers } = await seed(page);
  const response = await page.request.get(
    "/api/v1/statistics?days=7&timezone=Europe%2FMoscow",
    { headers },
  );
  expect(response.status()).toBe(200);
  const stats = await response.json();
  await page.goto("/home");
  await expect(
    page.getByRole("heading", {
      name: "Каждый ответ — шаг вперёд",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Период Home", exact: true })
    .getByRole("button", { name: "Сегодня", exact: true })
    .click();
  await expect(page.locator('[data-home-metric="materials"]')).toHaveText(
    String(stats.daily.at(-1).materials_reviewed),
  );
  await page.goto("/statistics");
  await page.getByRole("button", { name: "7 дней", exact: true }).click();
  await expect(
    page.locator('[data-stat-metric="materials"] > strong'),
  ).toHaveText(String(stats.totals.materials_reviewed));
  await page.getByRole("button", { name: "История", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "История повторений", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Направления", exact: true }).click();
  await expect(page.locator(".direction-row")).toContainText(
    "Atlas real collection",
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
});

test("real ownership rejects foreign folder reads and writes", async ({
  page,
  browser,
  baseURL,
}) => {
  const owner = await seed(page);
  const other = await browser.newContext({ baseURL });
  try {
    const p = await other.newPage();
    const stranger = await seed(p);
    expect(
      (
        await p.request.get(`/api/v1/folders/${owner.folder.id}`, {
          headers: stranger.headers,
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await p.request.patch(`/api/v1/folders/${owner.folder.id}`, {
          headers: stranger.headers,
          data: { title: "foreign overwrite" },
        })
      ).status(),
    ).toBe(404);
    const own = await page.request.get(`/api/v1/folders/${owner.folder.id}`, {
      headers: owner.headers,
    });
    expect((await own.json()).title).toBe("Atlas real collection");
  } finally {
    await other.close();
  }
});

test("logout-all revokes refresh sessions and clears another tab", async ({
  page,
}) => {
  await seed(page);
  const second = await page.context().newPage();
  await second.goto("/settings");
  await expect(
    second.getByRole("heading", { name: "Внешний вид", exact: true }),
  ).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Общие", exact: true }).click();
  await page
    .getByRole("button", { name: "Выйти на всех устройствах", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    second.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await second.reload();
  await expect(
    second.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await second.close();
});

test("Atlas library has four layouts and real folder preview without old hero", async ({
  page,
}) => {
  await seed(page);
  await expect(page.locator(".library-overview")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Компактная сетка", exact: true })
    .click();
  await expect(page.locator(".library-navigation-root")).toHaveAttribute(
    "data-library-view",
    "compact",
  );
  await page
    .getByRole("button", { name: "Плотная сетка", exact: true })
    .click();
  await page.locator(".folder-menu-trigger").first().click();
  await page
    .getByRole("button", { name: "Preview Atlas real collection", exact: true })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Folder preview" }),
  ).toContainText("evidence");
});

test("Atlas Focus uses real server card and flip never grades", async ({
  page,
}) => {
  const { folder } = await seed(page);
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await expect(page.locator(".learning-card")).toBeVisible();
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/actions")) writes.push(r.postData() || "");
  });
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Flip to question", exact: true }),
  ).toBeVisible();
  expect(writes).toEqual([]);
  const authoritative = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/combined/current") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Correct", exact: true }).click();
  const server = await (await authoritative).json();
  await expect.poll(() => writes.length).toBe(1);
  await page.reload();
  if (server.current) {
    await expect(page.locator(".learning-card")).toBeVisible();
    await expect(page.locator(".learning-front")).toContainText(
      server.current.presentation.question[0].value,
    );
  } else await expect(page.locator(".summary-card")).toBeVisible();
});

test("difficulty changes directly through original material API without grading", async ({
  page,
}) => {
  const { folder, material, headers } = await seed(page);
  await page.goto(`/folders/${folder.id}`);
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const control = page.getByRole("group", {
    name: "Сложность материала",
    exact: true,
  });
  await expect(
    control.getByRole("button", { name: "Сложная", exact: true }),
  ).toBeEnabled();
  const grades: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/actions")) grades.push(r.postData() || "");
  });
  await control.getByRole("button", { name: "Сложная", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Сохранено" }),
  ).toBeVisible();
  const stored = await page.request.get(
    `/api/v1/folders/${folder.id}/materials/${material.id}`,
    { headers },
  );
  expect(stored.status()).toBe(200);
  const dto = await stored.json();
  expect(dto.difficulty).toBe("hard");
  expect(dto.values.foreign).toBe("evidence");
  expect(grades).toEqual([]);
  expect(dialogs).toEqual([]);
  await page.reload();
  await expect(
    control.getByRole("button", { name: "Сложная", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { initialConfig } from "../src/fields-config";
import { defaultPreferences } from "../src/library/preferences";
import { periods } from "../src/atlas/statistics-periods";

test.use({ video: "on" });
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on("pageerror", (e) => list.push(e.message));
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      !(
        m.location().url.includes("/auth/browser/refresh") &&
        m.text().includes("401")
      )
    )
      list.push(m.text());
  });
});
test.afterEach(async ({ page }, info) => {
  await info.attach("console-check", {
    body: JSON.stringify(errors.get(page)),
    contentType: "application/json",
  });
  expect(errors.get(page)).toEqual([]);
});
test("real training history sorts, deduplicates, renames and removes folders", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  const { folder, headers } = await seed(page);
  const response = await page.request.post("/api/v1/folders", {
    headers,
    data: {
      title: `Home QA second ${Date.now()}`,
      template_key: "english_words",
    },
  });
  expect(response.ok()).toBe(true);
  const second = await response.json();
  expect(
    (
      await page.request.post(`/api/v1/folders/${second.id}/materials`, {
        headers,
        data: {
          values: { foreign: "practice", native: "практика" },
          difficulty: "easy",
        },
      })
    ).ok(),
  ).toBe(true);
  const home = async () => {
    await page.goto("/home");
    await page
      .locator(".hp-sections")
      .getByRole("button", { name: "Недавние", exact: true })
      .click();
  };
  await page.goto(`/folders/${folder.id}`);
  await expect(
    page.getByRole("button", { name: "Train folder", exact: true }),
  ).toBeVisible();
  await home();
  await expect(
    page.locator(`.hp-recent-list a[href='/folders/${folder.id}']`),
  ).toHaveCount(0);
  const train = async (id: string) => {
    await page.goto(`/folders/${id}`);
    await page
      .getByRole("button", { name: "Train folder", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Start training", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Flip to answer", exact: true }),
    ).toBeVisible();
  };
  await train(folder.id);
  await home();
  await expect(page.locator(".hp-recent-list a").first()).toContainText(
    folder.title,
  );
  await train(second.id);
  await home();
  await expect(page.locator(".hp-recent-list a").first()).toContainText(
    second.title,
  );
  await train(folder.id);
  await home();
  await expect(page.locator(".hp-recent-list a").first()).toContainText(
    folder.title,
  );
  await expect(
    page.locator(`.hp-recent-list a[href='/folders/${folder.id}']`),
  ).toHaveCount(1);
  expect(
    (
      await page.request.patch(`/api/v1/folders/${folder.id}`, {
        headers,
        data: { title: "Renamed trained folder" },
      })
    ).ok(),
  ).toBe(true);
  await home();
  await expect(page.locator(".hp-recent-list a").first()).toContainText(
    "Renamed trained folder",
  );
  await page.screenshot({
    path: info.outputPath("real-history.png"),
    fullPage: true,
  });
  await page.locator(".hp-recent-list a").first().click();
  await expect(page).toHaveURL(new RegExp(`/folders/${folder.id}$`));
  expect(
    (
      await page.request.delete(`/api/v1/folders/${folder.id}`, { headers })
    ).ok(),
  ).toBe(true);
  await home();
  await expect(
    page.locator(`.hp-recent-list a[href='/folders/${folder.id}']`),
  ).toHaveCount(0);
  await expect(page.locator(".hp-recent-list")).toContainText(second.title);
  await page.reload();
  await page
    .locator(".hp-sections")
    .getByRole("button", { name: "Недавние", exact: true })
    .click();
  await expect(page.locator(".hp-recent-list")).toContainText(second.title);
});

test("timezone is response driven with click dismissal", async ({ page }) => {
  await fixture(page, 1, "America/New_York");
  await page.goto("/statistics");
  const button = page.getByRole("button", {
    name: "Часовой пояс статистики",
    exact: true,
  });
  await expect(button).toHaveCSS("opacity", "0");
  await page.locator(".period-scale").hover();
  await expect(button).toHaveCSS("opacity", "1");
  await expect(page.locator(".period-timezone:popover-open")).toHaveCount(0);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".period-timezone:popover-open")).toContainText(
    "America/New_York",
  );
  await page
    .getByRole("heading", { name: "История обучения", exact: true })
    .click();
  await expect(page.locator(".period-timezone:popover-open")).toHaveCount(0);
});

test("calendar boundaries follow the response timezone rather than a fixed offset", () => {
  const now = new Date("2026-11-23T02:00:00Z");
  expect(periods("Дни", now, "Europe/Moscow").at(-1)?.start).toBe("2026-11-23");
  expect(periods("Дни", now, "America/New_York").at(-1)?.start).toBe(
    "2026-11-22",
  );
  expect(periods("Недели", now, "Europe/Moscow").at(-1)?.start).toBe(
    "2026-11-23",
  );
  expect(periods("Недели", now, "America/New_York").at(-1)?.start).toBe(
    "2026-11-16",
  );
});

for (const count of [1, 5])
  test(`recent preview ${count}`, async ({ page }) => {
    await fixture(page, count);
    await page.goto("/home");
    await page
      .locator(".hp-sections")
      .getByRole("button", { name: "Недавние", exact: true })
      .click();
    await expect(page.locator(".hp-recent-list a")).toHaveCount(count);
    await expect(
      page
        .locator(".hp-recent-list")
        .getByRole("button", { name: /Показать все/ }),
    ).toHaveCount(0);
  });

test.describe("touch timezone", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } });
  test("carousel keyboard and native touch keep period navigation", async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await fixture(page);
    await page.goto("/statistics");
    const track = page.getByLabel("Карусель периодов", { exact: true });
    await track.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".period-navigation")).toContainText("13 / 14");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".period-navigation")).toContainText("14 / 14");
    await track.scrollIntoViewIfNeeded();
    const rect = (await track.boundingBox())!;
    const y = Math.max(90, Math.min(450, rect.y + rect.height / 2));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 70, y }],
    });
    for (let x = 90; x <= 250; x += 20) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y }],
      });
      await page.waitForTimeout(25);
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator(".period-navigation")).not.toContainText(
      "14 / 14",
    );
    await page.screenshot({ path: info.outputPath("touch-carousel.png") });
    await page.goto("/home");
    await page.goBack();
    await expect(page.locator(".period-navigation")).toContainText("14 / 14");
  });
  test("unknown zone and direct touch", async ({ page }, info) => {
    await fixture(page, 0, "invalid/zone");
    await page.goto("/statistics");
    const button = page.getByRole("button", {
      name: "Часовой пояс статистики",
      exact: true,
    });
    await expect(button).toHaveCSS("opacity", "1");
    await button.tap();
    const popover = page.locator(".period-timezone:popover-open");
    await expect(popover).toContainText("Часовой пояс не определён");
    const bounds = await popover.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(568);
    await page.screenshot({ path: info.outputPath("touch-timezone.png") });
    await popover.getByRole("button", { name: "Закрыть", exact: true }).tap();
    await expect(popover).toHaveCount(0);
  });
});

test("Home hold lifts the folder with normal motion", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await fixture(page);
  await page.goto("/home");
  const favorite = page
    .locator(".hp-favourites .fidelity-folder-surface")
    .first();
  await favorite.focus();
  await favorite.hover();
  await page.waitForTimeout(250);
  await page.mouse.down();
  await expect(favorite.locator("..")).toHaveAttribute("data-pressing", "true");
  await expect
    .poll(() =>
      favorite.evaluate(
        (n) => new DOMMatrix(getComputedStyle(n).transform).m42,
      ),
    )
    .toBeLessThan(-1);
  await page.screenshot({ path: info.outputPath("home-lift.png") });
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await favorite.hover();
  await page.waitForTimeout(250);
  await page.mouse.down();
  await expect
    .poll(() =>
      favorite.evaluate(
        (n) => new DOMMatrix(getComputedStyle(n).transform).m42,
      ),
    )
    .toBe(0);
  await page.mouse.move(0, 0);
  await page.mouse.up();
});

async function fixture(page: Page, trained = 0, timezone = "Europe/Moscow") {
  const folders = Array.from({ length: 10 }, (_, i) => ({
    id: `f${i}`,
    title:
      i === 0
        ? "Go — понимание и практика длинного названия папки"
        : `Folder ${i}`,
    template_key: "english_words",
    config: initialConfig("english_words"),
    config_version: 1,
    training_config: { default_algorithm_key: "english_basic", pool_size: 5 },
    training_config_version: 1,
    material_count: 1,
    due_count: 0,
    learning_count: 0,
    completed_count: 0,
    topics: [],
    selected_plan: null,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
  }));
  const prefs = defaultPreferences();
  prefs.categories = [{ id: "study", name: "Study", collapsed: false }];
  for (let i = 0; i < 10; i++)
    prefs.folders[`f${i}`] = {
      favorite: i < 2,
      categoryId: i === 0 ? "study" : null,
      color: i ? "blue" : "pink",
      lastUsedAt: Date.now(),
      ...(i < trained
        ? { lastTrainedAt: Date.parse("2026-11-22T12:00:00Z") + i * 60000 }
        : {}),
    };
  await page.addInitScript((prefs) => {
    if (!localStorage.getItem("knowledge:library-preferences:step04"))
      localStorage.setItem(
        "knowledge:library-preferences:step04",
        JSON.stringify(prefs),
      );
  }, prefs);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { transport: "bearer" } });
    if (path.endsWith("/auth/browser/refresh"))
      return route.fulfill({
        json: {
          access_token: "fixture",
          user: {
            id: "step04",
            nickname: "Stage 04 fixture",
            status: "active",
          },
        },
      });
    if (path.endsWith("/library"))
      return route.fulfill({
        json: {
          folders,
          totals: {
            folder_count: folders.length,
            material_count: folders.length,
            due_count: 0,
            learning_count: 0,
            completed_count: 0,
          },
        },
      });
    if (path.endsWith("/statistics"))
      return route.fulfill({
        json: {
          days: Number(url.searchParams.get("days")),
          timezone,
          totals: {
            answers: 12,
            correct: 9,
            wrong: 3,
            materials_reviewed: 2,
            sessions: 2,
            stage_promotions: 1,
            active_days: 2,
          },
          daily: [
            {
              date: "2026-11-21",
              answers: 8,
              correct: 6,
              wrong: 2,
              sessions: 1,
              materials_reviewed: 1,
              stage_promotions: 1,
            },
            {
              date: "2026-11-22",
              answers: 4,
              correct: 3,
              wrong: 1,
              sessions: 1,
              materials_reviewed: 1,
              stage_promotions: 0,
            },
          ],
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
    return route.fulfill({
      status: 404,
      json: { error: "fixture_route_missing" },
    });
  });
  return folders;
}

test("statistics composition capture", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await page.goto("/statistics");
  await page.locator(".period-card.current").waitFor();
  await page.locator(".period-history").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("statistics.png") });
  await info.attach("geometry", {
    body: JSON.stringify(
      await page.locator(".period-card.current").boundingBox(),
    ),
    contentType: "application/json",
  });
});
test("opening a folder is not training history", async ({ page }, info) => {
  await fixture(page);
  await page.goto("/home");
  await expect(page.locator(".hp-sections")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("home-before-or-after.png"),
    fullPage: true,
  });
  await page
    .locator(".hp-sections")
    .getByRole("button", { name: "Недавние", exact: true })
    .click();
  await expect(page.locator(".hp-recent-list")).toContainText(
    "Пока нет недавних тренировок",
  );
  await page.goto("/folders/f0");
  await expect(
    page.getByRole("heading", { name: /Go —/ }).first(),
  ).toBeVisible();
  await page.goto("/home");
  await page
    .locator(".hp-sections")
    .getByRole("button", { name: "Недавние", exact: true })
    .click();
  await expect(page.locator(".hp-recent-list")).toContainText(
    "Пока нет недавних тренировок",
  );
});

for (const width of [320, 360, 390, 430, 768, 1280, 1440])
  test(`home and statistics ${width}`, async ({ page }, info) => {
    await page.setViewportSize({
      width,
      height: (
        {
          320: 568,
          360: 800,
          390: 844,
          430: 932,
          768: 1024,
          1280: 800,
          1440: 900,
        } as Record<number, number>
      )[width],
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await fixture(page, 10);
    await page.goto("/home");
    await page
      .locator(".hp-sections")
      .getByRole("button", { name: "Недавние", exact: true })
      .click();
    const recent = page.locator(".hp-recent-list");
    await expect(recent.getByRole("link")).toHaveCount(5);
    await expect(recent.getByRole("link").first()).toContainText("Folder 9");
    await recent.getByRole("button", { name: /Показать все/ }).click();
    await expect(recent.getByRole("link")).toHaveCount(10);
    await page.evaluate(() => {
      (document.activeElement as HTMLElement)?.blur();
      window.scrollTo(0, 0);
    });
    await page.screenshot({
      path: info.outputPath("home.png"),
      fullPage: true,
    });
    for (const i of [0, 1]) {
      const favorite = page
        .locator(".hp-favourites .fidelity-folder-surface")
        .nth(i);
      await favorite.scrollIntoViewIfNeeded();
      const skin = await favorite.evaluate(
        (n) => getComputedStyle(n).backgroundColor,
      );
      await favorite.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(favorite).toBeFocused();
      await expect(favorite).toHaveCSS(
        "outline-color",
        await favorite.evaluate((n) => getComputedStyle(n).borderColor),
      );
      await favorite.hover();
      await page.waitForTimeout(250);
      await page.mouse.down();
      await expect(favorite.locator("..")).toHaveAttribute(
        "data-pressing",
        "true",
      );
      await expect(favorite).toHaveCSS("background-color", skin);
      await expect
        .poll(() => favorite.evaluate((n) => getComputedStyle(n).boxShadow))
        .not.toBe("none");
      const color = await favorite.evaluate((n) => {
        const span = document.createElement("span");
        span.style.color =
          getComputedStyle(n).getPropertyValue("--folder-color");
        n.append(span);
        const rgb = getComputedStyle(span).color;
        span.remove();
        return rgb;
      });
      await expect(favorite).toHaveCSS("border-color", color);
      await page.screenshot({
        path: info.outputPath(`favorite-press-${i}.png`),
      });
      await page.mouse.move(0, 0);
      await page.mouse.up();
      await favorite.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(favorite).toBeFocused();
      await expect(favorite).toHaveCSS("outline-color", color);
    }
    const filters = page.getByRole("group", {
      name: "Секции Home",
      exact: true,
    });
    await filters.getByRole("button", { name: "Study", exact: true }).click();
    await expect(
      page.locator(".hp-sections > .hp-folders .folder-card"),
    ).toHaveCount(1);
    await filters
      .getByRole("button", { name: "Все папки", exact: true })
      .click();
    await expect(
      page.locator(".hp-sections > .hp-folders .folder-card"),
    ).toHaveCount(10);
    await page.goto("/statistics");
    await expect(page.locator(".period-card.current")).toBeVisible();
    const history = page.locator(".period-history");
    await expect(history).toBeVisible();
    await history.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("statistics.png") });
    await expect(history).not.toContainText("Повторения из вашего аккаунта ·");
    const infoButton = history.getByRole("button", {
      name: "Часовой пояс статистики",
      exact: true,
    });
    await infoButton.focus();
    await expect(infoButton).toHaveCSS("opacity", "1");
    await expect(page.locator(".period-timezone:popover-open")).toHaveCount(0);
    await infoButton.click();
    await expect(page.locator(".period-timezone:popover-open")).toContainText(
      "Europe/Moscow",
    );
    await page.screenshot({ path: info.outputPath("timezone.png") });
    await page.keyboard.press("Escape");
    await expect(page.locator(".period-timezone:popover-open")).toHaveCount(0);
    await expect(infoButton).toBeFocused();
    const current = page.locator(".period-card.current");
    await expect(current).toContainText("2026-11-22");
    await expect(current.locator("dd").first()).toHaveText("4");
    for (const [mode, count, answers] of [
      ["Недели", 8, 12],
      ["Месяцы", 6, 12],
      ["90 дней", 3, 12],
      ["Дни", 14, 4],
    ] as const) {
      await history.getByRole("button", { name: mode, exact: true }).click();
      await expect(page.locator(".period-navigation")).toContainText(
        `${count} / ${count}`,
      );
      await expect(current.locator("dd").first()).toHaveText(String(answers));
    }
    await current
      .getByRole("button", { name: "Подробнее", exact: true })
      .click();
    await expect(current).toContainText("Уникальных материалов: 1");
    await current
      .getByRole("button", { name: "Подробнее", exact: true })
      .click();
    const gap = await current.evaluate((node) => {
      const button = node.querySelector("button")!.getBoundingClientRect();
      return node.getBoundingClientRect().bottom - button.bottom;
    });
    expect(gap).toBeLessThan(40);
    await info.attach("geometry", {
      body: JSON.stringify({
        width,
        footerGap: gap,
        card: await current.boundingBox(),
        navigation: await page.locator(".period-navigation").boundingBox(),
      }),
      contentType: "application/json",
    });
    await page.locator(".period-dots button").first().click();
    await expect(page.locator(".period-navigation")).toContainText("1 / 14");
    await expect(
      history.getByRole("button", { name: "Предыдущий период", exact: true }),
    ).toBeDisabled();
    await expect(current).toContainText("Нет повторений");
    await history.getByRole("button", { name: "Дни", exact: true }).click();
    await expect(page.locator(".period-navigation")).toContainText("1 / 14");
    await page.locator(".period-dots button").last().click();
    await expect(
      history.getByRole("button", { name: "Следующий период", exact: true }),
    ).toBeDisabled();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.reload();
    await expect(page.locator(".period-navigation")).toContainText("14 / 14");
  });

async function seed(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  const account = process.env.ATLAS_QA_ACCOUNT_FILE
    ? JSON.parse(await readFile(process.env.ATLAS_QA_ACCOUNT_FILE, "utf8"))
    : null;
  const auth = await page.evaluate(
    async (account) => {
      const r = await fetch(
        `/api/v1/auth/browser/${account ? "login" : "register"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            account || {
              nickname: `vf${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`,
              password: "FidelityTest2026!",
            },
          ),
        },
      );
      if (!r.ok) throw Error("Register " + r.status);
      return r.json();
    },
    account ? { nickname: account.nickname, password: account.password } : null,
  );
  const headers = { Authorization: `Bearer ${auth.access_token}` };
  const response = await page.request.post("/api/v1/folders", {
    headers,
    data: { title: `Home QA ${Date.now()}`, template_key: "english_words" },
  });
  expect(response.status()).toBe(201);
  const folder = await response.json();
  const material = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: { foreign: "evidence", native: "доказательство" },
        metadata: { topic: "QA" },
        difficulty: "easy",
      },
    },
  );
  expect(material.status()).toBe(201);
  await page.reload();
  await page.locator(".folder-card").first().waitFor();
  return { folder, headers };
}

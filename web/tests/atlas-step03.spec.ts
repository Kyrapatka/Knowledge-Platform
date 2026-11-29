import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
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
    data: { title: `Focus QA ${Date.now()}`, template_key: "english_words" },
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

test.use({ video: "on", hasTouch: true });
const browserErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // Anonymous bootstrap intentionally probes the refresh endpoint.
    if (
      message.location().url.includes("/auth/browser/refresh") &&
      message.text().includes("401")
    )
      return;
    errors.push(message.text());
  });
});
test.afterEach(async ({ page }, info) => {
  const errors = browserErrors.get(page) || [];
  await info.attach("console-check", {
    body: JSON.stringify({ errors }),
    contentType: "application/json",
  });
  expect(errors).toEqual([]);
});
test("answer sections reveal sequentially after continued scroll and respect manual close", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { folder, headers } = await seed(page);
  const list = await page.request.get(
    `/api/v1/library/folders/${folder.id}/materials`,
    { headers },
  );
  const material = (await list.json()).items[0];
  const patched = await page.request.patch(
    `/api/v1/folders/${folder.id}/materials/${material.id}`,
    {
      headers,
      data: {
        values: {
          foreign: "evidence",
          native: "доказательство",
          definition: "Definition\n\n".repeat(100),
          example: "This is evidence.\n".repeat(40),
          sources: "https://example.com/reference",
        },
      },
    },
  );
  expect(patched.ok()).toBe(true);
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  const scroll = page.locator(".slot-current .training-card-scroll");
  const headings = scroll.locator(".detail-heading");
  await expect(headings).toHaveCount(3);
  const first = headings.first();
  await first.scrollIntoViewIfNeeded();
  await expect(first).toHaveAttribute("aria-expanded", "false");
  const beforeSwipe = await page
    .locator(".slot-current .learning-card")
    .getAttribute("data-material-id");
  const bounds = (await scroll.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height - 35 },
    ],
  });
  for (let i = 1; i <= 4; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height - 35 - i * 35,
        },
      ],
    });
    await page.waitForTimeout(25);
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
  await expect(page.locator(".slot-current .learning-card")).toHaveAttribute(
    "data-side",
    "answer",
  );
  await expect(page.locator(".slot-current .learning-card")).toHaveAttribute(
    "data-material-id",
    beforeSwipe!,
  );
  await scroll.hover();
  await page.mouse.wheel(0, 20);
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await page.mouse.wheel(0, 100);
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(headings.nth(1)).toHaveAttribute("aria-expanded", "false");
  await first.click();
  await page.mouse.wheel(0, 150);
  await expect(first).toHaveAttribute("aria-expanded", "false");
  for (let i = 1; i < 3; i++) {
    const h = headings.nth(i);
    await h.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await scroll.hover();
    await page.mouse.wheel(0, 20);
    await page.mouse.wheel(0, 100);
    await expect(h).toHaveAttribute("aria-expanded", "true");
  }
  await page.screenshot({ path: info.outputPath("revealed-sections.png") });
  await page
    .getByRole("button", { name: "Flip to question", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  await expect(first).toHaveAttribute("aria-expanded", "false");
  const savedTop = await scroll.evaluate((n) => {
    n.scrollTop = 100;
    return n.scrollTop;
  });
  await page.getByRole("button", { name: "Correct", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Вперёд по вопросам", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Вперёд по вопросам", exact: true })
    .click();
  await expect(page.locator(".training-nav-bottom")).toContainText(
    "История просмотра",
  );
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(headings.nth(1)).toHaveAttribute("aria-expanded", "true");
  await expect
    .poll(() => scroll.evaluate((n) => n.scrollTop))
    .toBeCloseTo(savedTop, 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
});
for (const [width, height] of [
  [320, 568],
  [360, 800],
  [390, 844],
  [430, 932],
  [1280, 800],
])
  test(`Focus layout and summary ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const { folder } = await seed(page);
    await page
      .getByRole("button", {
        name: `Действия папки ${folder.title}`,
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: `Train ${folder.title}`, exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Start training", exact: true })
      .click();
    const card = page.locator(".slot-current .training-card-scroll");
    await expect(card).toBeVisible();
    await page.waitForTimeout(450);
    await info.attach("geometry", {
      body: JSON.stringify(
        await page.locator(".focus-page").evaluate((n) =>
          [
            ...n.querySelectorAll<HTMLElement>(
              ".training-carousel-viewport,.slot-current,.training-card-scroll,.training-card-meta",
            ),
          ].map((e) => ({
            cls: e.className,
            h: e.offsetHeight,
            y: e.getBoundingClientRect().y,
            cssH: getComputedStyle(e).height,
            max: getComputedStyle(e).maxHeight,
          })),
        ),
      ),
      contentType: "application/json",
    });
    await page.screenshot({ path: info.outputPath("question.png") });
    const b = (await card.boundingBox())!;
    // Compare to the measured 260px baseline, allowing the real context/meta
    // height to vary rather than imposing a fixed card height on the product.
    if (width === 390) expect(b.height).toBeGreaterThanOrEqual(260 * 1.25);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const finish = page.getByRole("button", { name: "Завершить", exact: true });
    const back = page.getByRole("link", {
      name: "Back to library",
      exact: true,
    });
    expect((await finish.boundingBox())!.x).toBeGreaterThan(
      (await back.boundingBox())!.x,
    );
    const finishBox = (await finish.boundingBox())!,
      backBox = (await back.boundingBox())!;
    expect(
      Math.abs(
        finishBox.y + finishBox.height / 2 - backBox.y - backBox.height / 2,
      ),
    ).toBeLessThan(6);
    await page
      .getByRole("button", { name: "Flip to answer", exact: true })
      .click();
    await page.locator(".slot-current .learning-rotor").evaluate(async (n) => {
      await Promise.all(
        n.getAnimations().map((a) => a.finished.catch(() => {})),
      );
    });
    await page.screenshot({ path: info.outputPath("answer.png") });
    const difficulty = page.getByRole("group", {
      name: "Сложность материала",
      exact: true,
    });
    await difficulty
      .getByRole("button", { name: "Сложная", exact: true })
      .click();
    await expect(
      difficulty.getByRole("button", { name: "Сложная", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(difficulty.locator("[aria-pressed=true]")).toHaveCount(1);
    await expect(
      difficulty.getByRole("button", { name: "Сложная", exact: true }),
    ).toHaveCSS("background-color", "rgb(255, 98, 110)");
    await expect(page.locator(".slot-current .learning-card")).toHaveAttribute(
      "data-side",
      "answer",
    );
    const audio = page.getByRole("button", { name: /^Звук:/ });
    const audioName = await audio.getAttribute("aria-label");
    await audio.click();
    await expect(audio).not.toHaveAttribute("aria-label", audioName!);
    const wrong = (await page
      .getByRole("button", { name: "Wrong", exact: true })
      .boundingBox())!;
    const correct = (await page
      .getByRole("button", { name: "Correct", exact: true })
      .boundingBox())!;
    expect(Math.abs(wrong.height - correct.height)).toBeLessThan(1);
    const meta = (await page
      .locator(".slot-current .training-card-meta")
      .boundingBox())!;
    expect(wrong.y).toBeGreaterThanOrEqual(meta.y + meta.height);
    const navigation = (await page
      .locator(".training-nav-bottom")
      .boundingBox())!;
    expect(wrong.y - meta.y - meta.height).toBeLessThanOrEqual(
      navigation.height + 64,
    );
    expect(correct.y + correct.height).toBeLessThanOrEqual(height);
    await finish.click();
    const summary = page.getByRole("region", { name: "Итоги тренировки" });
    await expect(summary).toBeVisible();
    await expect(
      summary.getByRole("button", { name: "Undo last answer", exact: true }),
    ).toBeDisabled();
    await page.screenshot({ path: info.outputPath("summary.png") });
    await summary
      .getByRole("button", { name: "Продолжить тренировку", exact: true })
      .click();
    await expect(card).toBeVisible();
    if (width === 1280) {
      await finish.click();
      await summary
        .getByRole("link", { name: "Результаты", exact: true })
        .click();
      await expect(page).toHaveURL(/statistics/);
      await page.goBack();
      await expect(card).toBeVisible();
      await finish.click();
      await summary
        .getByRole("button", { name: "Новое занятие", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(
        page
          .getByRole("dialog")
          .getByRole("heading", { name: "Настройки тренировки", exact: true }),
      ).toBeFocused();
    }
  });

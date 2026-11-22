import { expect, test, type Page } from "@playwright/test";
test.use({ hasTouch: true });

async function account(page: Page) {
  const interval = Number(process.env.ATLAS_QA_AUTH_INTERVAL_MS || 0);
  if (interval > 0)
    await new Promise((resolve) => setTimeout(resolve, interval));
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  const auth = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/browser/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: `quality${Date.now().toString(36)}`,
        password: "FinalQuality2026!",
      }),
    });
    if (!response.ok) throw Error(`QA registration: ${response.status}`);
    return response.json();
  });
  return { headers: { Authorization: `Bearer ${auth.access_token}` } };
}

test("long real material remains readable on touch, in full answer and at 200 percent equivalent layout", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const { headers } = await account(page);
  const folderResponse = await page.request.post("/api/v1/folders", {
    headers,
    data: {
      title:
        "Очень длинное название папки с реальными материалами и важными уточнениями для чтения",
      template_key: "interview_questions",
    },
  });
  expect(folderResponse.status()).toBe(201);
  const folder = await folderResponse.json();
  const question =
    "Как обеспечить согласованность данных при параллельных изменениях? ".repeat(
      18,
    );
  const answer =
    "## Подробное объяснение\n\n" +
    "Проверяем реальный материал, перенос строк и доступ к полному ответу. ".repeat(
      110,
    ) +
    "\n\n```go\n" +
    "transaction := database.Begin() // длинная строка ".repeat(25) +
    "\n```\n\n$$E=mc^2$$";
  const materialResponse = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: {
          question,
          short_answer: "Использовать транзакции и проверку версии данных.",
          answer,
          sources: "https://example.com/" + "long-path/".repeat(35),
        },
        metadata: { topic: "Согласованность данных" },
        difficulty: "hard",
      },
    },
  );
  expect(materialResponse.status()).toBe(201);
  const material = await materialResponse.json();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`/folders/${folder.id}`);
  await expect(page.locator(".material-v2-row")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".material-row-open").first().tap();
  const preview = page.locator('[data-testid="material-preview"]');
  await expect(preview).toContainText("Использовать транзакции");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await page.locator(".learning-card").waitFor();
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  const full = page.getByRole("button", { name: "Полный ответ", exact: true });
  await full.focus();
  await page.keyboard.press("Enter");
  await expect(full).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".training-section-copy").first()).toContainText(
    "Подробное объяснение",
  );
  await expect(
    page.locator(".training-section-copy .katex").first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  // The card's own scroll area keeps long prose reachable without widening the page.
  expect(
    await page
      .locator(".training-card-scroll")
      .evaluate((node) => node.scrollHeight > node.clientHeight),
  ).toBe(true);
  await full.focus();
  await page.keyboard.press("Enter");
  await expect(full).toHaveAttribute("aria-expanded", "false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page
    .getByRole("button", { name: "Flip to question", exact: true })
    .click();
  await expect(page.locator(".learning-card")).toHaveAttribute(
    "data-side",
    "question",
  );
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 720,
    height: 500,
    deviceScaleFactor: 2,
    mobile: false,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("long-material-200-percent-equivalent.png"),
  });
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  const persisted = await (
    await page.request.get(
      `/api/v1/folders/${folder.id}/materials/${material.id}`,
      { headers },
    )
  ).json();
  expect(persisted.values).toEqual(material.values);
  expect(errors).toEqual([]);
});

test("settings preview retries a real failed read and restores keyboard focus from a palette menu", async ({
  page,
}) => {
  const { headers } = await account(page);
  const folder = await (
    await page.request.post("/api/v1/folders", {
      headers,
      data: { title: "Preview retry", template_key: "english_words" },
    })
  ).json();
  const created = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: { foreign: "resilience", native: "устойчивость" },
        difficulty: "easy",
      },
    },
  );
  expect(created.status()).toBe(201);
  let attempts = 0;
  await page.route(
    `**/api/v1/library/folders/${folder.id}/materials?**`,
    async (route) => {
      attempts++;
      if (attempts === 1) await route.abort("failed");
      else await route.continue();
    },
  );
  await page.goto("/settings");
  const preview = page.getByRole("complementary", {
    name: "Предпросмотр оформления",
    exact: true,
  });
  await expect(preview.getByRole("alert")).toBeVisible();
  await preview.getByRole("button", { name: "Try again", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(preview).toContainText("устойчивость");
  expect(attempts).toBe(2);
  const palette = page
    .locator(".settings-section")
    .getByRole("button", { name: /^Палитра:/ });
  await palette.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(palette).toBeFocused();
});

test("three hundred real folders remain searchable and responsive during view changes", async ({
  page,
}, info) => {
  test.setTimeout(180000);
  const { headers } = await account(page);
  for (let index = 0; index < 300; index++) {
    const response = await page.request.post("/api/v1/folders", {
      headers,
      data: {
        title: `Large library ${String(index).padStart(3, "0")}`,
        template_key: "english_words",
      },
    });
    expect(response.status()).toBe(201);
  }
  await page.reload();
  await expect(page.locator(".folder-card")).toHaveCount(300);
  const samples = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames: number[] = [],
          start = performance.now();
        document
          .querySelector<HTMLButtonElement>('button[aria-label="Список"]')!
          .click();
        const frame = (now: number) => {
          frames.push(now - start);
          if (now - start < 1000) requestAnimationFrame(frame);
          else resolve(frames);
        };
        requestAnimationFrame(frame);
      }),
  );
  await info.attach("large-library-frame-times", {
    body: JSON.stringify(samples),
    contentType: "application/json",
  });
  await page
    .getByRole("searchbox", { name: "Filter folders", exact: true })
    .fill("Large library 299");
  await expect(page.locator(".folder-card")).toHaveCount(1);
  await page
    .getByRole("searchbox", { name: "Filter folders", exact: true })
    .fill("");
  await expect(page.locator(".folder-card")).toHaveCount(300);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.getByRole("button", { name: "Сетка", exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("large-library-mobile.png") });
});

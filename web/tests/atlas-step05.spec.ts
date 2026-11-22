import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.use({ video: "on", hasTouch: true });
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

for (const [width, height] of [
  [320, 568],
  [360, 800],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1280, 800],
  [1440, 900],
])
  test(`integrated real journey ${width}`, async ({ page }, info) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({
      reducedMotion: width === 390 ? "no-preference" : "reduce",
    });
    const { folder, headers } = await seed(page);
    expect(
      (
        await page.request.post(`/api/v1/folders/${folder.id}/materials`, {
          headers,
          data: {
            values: { foreign: "continuity", native: "непрерывность" },
            difficulty: "easy",
          },
        })
      ).ok(),
    ).toBe(true);
    const checks: unknown[] = [];
    const capture = async (screen: string) => {
      await page.evaluate(async () => {
        await Promise.all(
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" &&
                a.effect?.getTiming().iterations !== Infinity,
            )
            .map((a) => a.finished.catch(() => {})),
        );
      });
      const audit = await page.evaluate(() => {
        const controls = [
          ...document.querySelectorAll<HTMLButtonElement>("button"),
        ]
          .filter((n) => {
            const r = n.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.height > 0 &&
              r.top < innerHeight &&
              r.bottom > 0 &&
              getComputedStyle(n).visibility !== "hidden"
            );
          })
          .map((n) => {
            const r = n.getBoundingClientRect();
            return {
              label:
                n.getAttribute("aria-label") || n.innerText.trim() || n.title,
              disabled: n.disabled,
              color: getComputedStyle(n).color,
              backgrounds: (() => {
                const result: {
                  color: string;
                  image: string;
                  opacity: string;
                }[] = [];
                for (
                  let node: HTMLElement | null = n;
                  node;
                  node = node.parentElement
                ) {
                  const css = getComputedStyle(node);
                  result.push({
                    color: css.backgroundColor,
                    image: css.backgroundImage,
                    opacity: css.opacity,
                  });
                }
                return result;
              })(),
              width: r.width,
              height: r.height,
              x: r.x,
              y: r.y,
            };
          });
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          controls,
          unnamed: controls.filter((n) => !n.label),
          header: document
            .querySelector(".atlas-topbar")
            ?.getBoundingClientRect()
            .toJSON(),
          heading: document
            .querySelector("main h1")
            ?.getBoundingClientRect()
            .toJSON(),
        };
      });
      checks.push({ screen, ...audit });
      expect(audit.overflow).toBe(false);
      expect(audit.unnamed).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${screen}.png`) });
    };
    await page.goto("/home");
    await expect(page.locator(".hp-sections")).toBeVisible();
    await capture("home");
    await page
      .locator(".hp-sections")
      .getByRole("button", { name: "Вся библиотека", exact: true })
      .click();
    await expect(page).toHaveURL(/\/$/);
    const folderCard = page.locator(`[data-folder-card-id='${folder.id}']`);
    await folderCard
      .getByRole("button", { name: `Favorite ${folder.title}`, exact: true })
      .click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture("library");
    await folderCard.locator("a.fidelity-folder-surface").click();
    await expect(page).toHaveURL(new RegExp(`/folders/${folder.id}$`));
    await expect(page.locator(".material-row-checkbox")).toHaveCount(2);
    await capture("folder");
    await page.locator(".material-row-open").first().click();
    await expect(page.getByTestId("material-preview")).toBeVisible();
    await capture("material-preview");
    await page
      .getByTestId("material-preview")
      .getByRole("button", { name: "Открыть", exact: true })
      .click();
    const details = page.getByRole("dialog", {
      name: "Material details",
      exact: true,
    });
    await expect(details).toBeVisible();
    expect(
      (await details
        .getByRole("button", { name: "Delete material", exact: true })
        .boundingBox())!.height,
    ).toBeGreaterThanOrEqual(40);
    await capture("material");
    await page.keyboard.press("Escape");
    await expect(details).not.toBeVisible();
    const preview = page.getByRole("dialog", {
      name: "Предпросмотр материала",
      exact: true,
    });
    if (await preview.isVisible()) {
      await page.keyboard.press("Escape");
      await expect(preview).not.toBeVisible();
    }
    await page
      .getByRole("button", { name: "Train folder", exact: true })
      .click();
    await expect(
      page
        .getByRole("dialog")
        .getByRole("heading", { name: "Настройки тренировки", exact: true }),
    ).toBeFocused();
    await capture("training-settings");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Start training", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Flip to answer", exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(450);
    await capture("focus-question");
    await page
      .getByRole("button", { name: "Flip to answer", exact: true })
      .click();
    await page.locator(".slot-current .learning-rotor").evaluate(async (n) => {
      await Promise.all(
        n.getAnimations().map((a) => a.finished.catch(() => {})),
      );
    });
    await capture("focus-answer");
    await page.getByRole("button", { name: "Correct", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Завершить", exact: true }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Завершить", exact: true }).click();
    const summary = page.getByRole("region", {
      name: "Итоги тренировки",
      exact: true,
    });
    await expect(summary.locator('[data-summary="correct"] strong')).toHaveText(
      "1",
    );
    await capture("summary");
    await summary
      .getByRole("link", { name: "Результаты", exact: true })
      .click();
    await expect(page.locator(".period-card.current")).toBeVisible();
    await capture("statistics");
    await page.goBack();
    await expect(page.locator(".focus-page")).toBeVisible();
    await page.getByRole("button", { name: "Завершить", exact: true }).click();
    await summary
      .getByRole("link", { name: "В библиотеку", exact: true })
      .click();
    await expect(folderCard).toBeVisible();
    await page.goto("/home");
    await page
      .locator(".hp-sections")
      .getByRole("button", { name: "Недавние", exact: true })
      .click();
    await expect(page.locator(".hp-recent-list a").first()).toHaveAttribute(
      "href",
      `/folders/${folder.id}`,
    );
    await expect(page.locator(".hp-favourites")).toContainText(folder.title);
    await capture("home-after-training");
    await info.attach("screen-audit", {
      body: JSON.stringify(checks),
      contentType: "application/json",
    });
  });

test("painted selection indicators keep readable active labels", async ({
  page,
}, info) => {
  const { folder } = await seed(page);
  const samples: {
    label: string;
    ratio: number;
    foreground: string;
    background: string;
  }[] = [];
  const measure = async () => {
    samples.push(
      ...(await page
        .locator(".motion-selection [aria-pressed='true']")
        .evaluateAll((nodes) => {
          const rgb = (value: string) => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext("2d")!;
            ctx.fillStyle = value;
            ctx.fillRect(0, 0, 1, 1);
            return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
          };
          const luminance = (values: number[]) =>
            values
              .map((n) => n / 255)
              .map((n) =>
                n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
              )
              .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
          return nodes.flatMap((node) => {
            const indicator = node
              .closest(".motion-selection")
              ?.querySelector(".motion-selection-indicator");
            if (!indicator || !node.getBoundingClientRect().width) return [];
            const foreground = getComputedStyle(node).color,
              background = getComputedStyle(indicator).backgroundColor;
            const [low, high] = [
              luminance(rgb(foreground)),
              luminance(rgb(background)),
            ].sort((a, b) => a - b);
            return [
              {
                label:
                  node.textContent?.trim() ||
                  node.getAttribute("aria-label") ||
                  "",
                ratio: (high + 0.05) / (low + 0.05),
                foreground,
                background,
              },
            ];
          });
        })),
    );
  };
  await measure();
  await page.goto(`/folders/${folder.id}`);
  await expect(page.locator(".material-row-checkbox")).toHaveCount(1);
  await measure();
  await page.goto("/statistics");
  await expect(page.locator(".metric-panel").first()).toBeVisible();
  await measure();
  await info.attach("painted-contrast", {
    body: JSON.stringify(samples),
    contentType: "application/json",
  });
  expect(samples.length).toBeGreaterThanOrEqual(4);
  for (const sample of samples)
    expect(sample.ratio, sample.label).toBeGreaterThanOrEqual(4.5);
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
    data: {
      title: `Integration QA ${Date.now()}`,
      template_key: "english_words",
    },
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

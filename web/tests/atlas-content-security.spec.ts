import { expect, test, type Locator, type Page } from "@playwright/test";

const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const allowed = [
  ["Документация", "https://docs.example.test/guides", "docs.example.test"],
  ["Архив", "http://archive.example.test:8080/", "archive.example.test:8080"],
];
const blocked = [
  ["Относительный путь", "/folders/plain-text"],
  ["Без схемы", "//external.example.test/"],
  ["Пустые данные пользователя", "https://@docs.example.test/"],
  ["Данные пользователя", "https://reader@docs.example.test/"],
  ["Управляющий символ", "https://docs.example.test/%0Aline"],
  ["Направление текста", "https://docs.example.test/%E2%80%AElabel"],
  ["Неподдерживаемая схема", "mailto:fixture@example.test"],
];
const appLinkLabel = "Адрес приложения";
const literalCode = '<em data-testid="raw-code-html">Обычный код</em>';
const markdown = [
  ...allowed.map(([label, url]) => `[${label}](${url})`),
  ...blocked.map(([label, url]) => `[${label}](${url})`),
  "![Внешний рисунок](https://external.example.test/picture.png)",
  '<em data-testid="raw-markdown-html">Обычный текст HTML</em>',
].join("\n\n");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const observed: string[] = [];
    Object.defineProperty(window, "atlasCSPViolations", { value: observed });
    document.addEventListener("securitypolicyviolation", (event) => {
      observed.push(`${event.disposition} ${event.effectiveDirective}`);
    });
  });
});

async function openWithPolicy(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.ok()).toBe(true);
  const headers = await response?.allHeaders();
  expect(headers?.["content-security-policy"]).toBe(policy);
  expect(headers?.["content-security-policy-report-only"]).toBeUndefined();
}

async function expectNoPolicyViolations(page: Page) {
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => resolve(0)));
      return Reflect.get(window, "atlasCSPViolations");
    }),
  ).toEqual([]);
}

async function expectSafeMarkdown(scope: Locator) {
  for (const [label, url, host] of allowed) {
    const link = scope.getByRole("link", { name: `${label} (${host})` });
    await expect(link).toHaveAttribute("href", url);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  for (const label of [...blocked.map(([label]) => label), appLinkLabel]) {
    await expect(scope.getByText(label, { exact: true })).toBeVisible();
    await expect(scope.getByRole("link", { name: label })).toHaveCount(0);
  }
  await expect(scope.getByTestId("raw-markdown-html")).toHaveCount(0);
  await expect(scope.locator("img, iframe")).toHaveCount(0);
}

test("stored Markdown keeps safe links and formulas under the app policy", async ({
  page,
  baseURL,
}) => {
  const foreign: string[] = [];
  page.on("request", (request) => {
    const { origin } = new URL(request.url());
    if (origin !== new URL(baseURL!).origin) foreign.push(origin);
  });
  await openWithPolicy(page, "/");
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  const account = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/browser/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: `csp${Date.now().toString(36)}`,
        password: "Atlas policy fixture 2026!",
      }),
    });
    if (!response.ok)
      throw new Error(`Fixture registration: ${response.status}`);
    return response.json();
  });
  const headers = { Authorization: `Bearer ${account.access_token}` };
  const savedMarkdown =
    markdown +
    `\n\n[${appLinkLabel}](${new URL("/folders/plain-text", baseURL!)})`;
  const created = await page.request.post("/api/v1/folders", {
    headers,
    data: {
      title: "Контент для проверки CSP",
      template_key: "interview_questions",
      description: savedMarkdown,
    },
  });
  expect(created.status()).toBe(201);
  const folder = await created.json();
  const material = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: {
          question: "Как выглядит проверочная формула?",
          short_answer: "Формула находится в полном ответе.",
          answer: savedMarkdown + "\n\n$$\\left(\\frac{1}{2}\\right)$$",
          code_example: literalCode,
        },
      },
    },
  );
  expect(material.status()).toBe(201);
  await expectNoPolicyViolations(page);

  await openWithPolicy(page, "/");
  const actions = page.getByRole("button", {
    name: `Действия папки ${folder.title}`,
  });
  await actions.click();
  await expect(
    page.getByRole("group", { name: `Действия: ${folder.title}` }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expectNoPolicyViolations(page);

  await openWithPolicy(page, `/folders/${folder.id}`);
  await expectSafeMarkdown(page.locator(".folder-description-text"));
  await page.locator(".material-row-open").first().click();
  const preview = page.getByTestId("material-preview");
  await expect(preview.locator(".katex")).toBeVisible();
  await expect(preview.locator("pre code").last()).toHaveText(literalCode);
  await expect(preview.getByTestId("raw-code-html")).toHaveCount(0);
  await expectSafeMarkdown(preview);
  await expectNoPolicyViolations(page);
  expect(foreign).toEqual([]);
});

test("local Swagger keeps its styles and can execute a liveness request under CSP", async ({
  page,
}) => {
  await openWithPolicy(page, "/swagger/");
  await expect(
    page.getByRole("heading", { name: /Knowledge Platform API/ }),
  ).toBeVisible();
  const operation = page.locator("#operations-Operations-live");
  await operation.locator(".opblock-summary").click();
  await operation.getByRole("button", { name: "Try it out" }).click();
  const live = page.waitForResponse((response) =>
    response.url().endsWith("/live"),
  );
  await operation.getByRole("button", { name: "Execute", exact: true }).click();
  expect((await live).status()).toBe(200);
  await expectNoPolicyViolations(page);

  const inlineStyleApplied = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.setAttribute("style", "display:none");
    document.body.append(probe);
    const hidden = getComputedStyle(probe).display === "none";
    probe.remove();
    return hidden;
  });
  expect(inlineStyleApplied).toBe(false);
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, "atlasCSPViolations")[0]),
    )
    .toMatch(/^enforce style-src(?:-attr)?$/);
});

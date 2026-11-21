import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "folder-import-recovery-final-1";
const origin = "http://127.0.0.1:8089";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({
  viewport: { width: 375, height: 1000 },
  reducedMotion: "reduce",
});
let completed = false,
  attempts = 0,
  committed = 0;
const errors = [];
try {
  const nickname = `fir${Date.now().toString(36)}`,
    password = "FolderRecovery2026!";
  const registered = await context.request.post(
    `${origin}/api/v1/auth/browser/register`,
    { headers: { Origin: origin }, data: { nickname, password } },
  );
  expect(registered.status()).toBe(201);
  const auth = await registered.json(),
    headers = { Authorization: `Bearer ${auth.access_token}` };
  await fs.writeFile(
    `tmp/fidelity/${phase}-account.json`,
    JSON.stringify({ nickname, password }),
  );
  const library = async () =>
    (await context.request.get(`${origin}/api/v1/library`, { headers })).json();
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page
    .getByRole("button", { name: "Import folder", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Импорт папки",
    exact: true,
  });
  const data = {
    format_version: 1,
    folder: { name: "Recovery words", template: "english_words" },
    items: [
      { word: "alpha", translation: "альфа" },
      { word: "beta", translation: "бета" },
    ],
  };
  await dialog.getByLabel("JSON file", { exact: true }).setInputFiles({
    name: "words.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await dialog.getByRole("button", { name: "Check file", exact: true }).click();
  await expect(dialog.getByLabel("Import preview")).toContainText(
    "Recovery words",
  );
  expect((await library()).folders).toHaveLength(0);
  await page.route("**/api/v1/folders/import", async (route) => {
    attempts++;
    if (attempts === 1)
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({
          error: "forbidden",
          message: "QA forbidden import",
        }),
      });
    const result = await route.fetch();
    expect(result.status()).toBe(201);
    committed++;
    await route.abort("connectionreset");
  });
  const submit = dialog.getByRole("button", {
    name: "Import folder",
    exact: true,
  });
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("QA forbidden import");
  await expect(submit).toBeEnabled();
  expect((await library()).folders).toHaveLength(0);
  await submit.click();
  await expect(
    dialog
      .getByRole("alert")
      .filter({ hasText: "Результат импорта не подтверждён" }),
  ).toBeVisible();
  await expect(submit).toBeDisabled();
  await submit.evaluate((el) => el.click());
  expect(attempts).toBe(2);
  expect(committed).toBe(1);
  const actual = await library();
  expect(actual.folders).toHaveLength(1);
  expect(actual.folders[0].material_count).toBe(2);
  await page.screenshot({ path: path.join(out, "uncertain-commit-375.png") });
  await dialog
    .getByRole("button", { name: "Проверить библиотеку", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".folder-card")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".folder-card")).toHaveCount(1);
  expect((await library()).folders[0].material_count).toBe(2);
  expect(attempts).toBe(2);
  expect(errors).toEqual([]);
  completed = true;
} finally {
  await context.close();
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, completed, attempts, committed, errors }, null, 2),
  );
}
console.log(JSON.stringify({ phase, completed, attempts, committed, errors }));

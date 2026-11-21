import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "deep-links-final-1",
  origin = "http://127.0.0.1:8089";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" }),
  errors = [],
  results = [];
let completed = false;
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    // Begin with no cookies: the actual requested folder URL must survive login.
    const folderURL = `${origin}/folders/${account.folders.go}`;
    await page.goto(folderURL);
    await page.getByLabel("Username", { exact: true }).fill(account.nickname);
    await page.getByLabel("Password", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      page.locator(".folder-shared-heading h1"),
    ).toHaveAccessibleName("Go Backend");
    expect(page.url()).toBe(folderURL);
    results.push({ state: "bookmark-through-login", passed: true });
    const id = await page
      .locator("[data-material-id]")
      .first()
      .getAttribute("data-material-id");
    const materialURL = `${folderURL}?material=${id}`;
    await page.goto(materialURL);
    await expect(
      page.getByRole("dialog", { name: "Material details", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("dialog", { name: "Material details", exact: true }),
    ).toBeVisible();
    expect(page.url()).toBe(materialURL);
    results.push({ state: "material-deep-link-reload", passed: true });
    await page.goto(origin);
    await expect(page.locator(".folder-grid")).toBeVisible();
    await page.goto(folderURL);
    await expect(
      page.locator(".folder-shared-heading h1"),
    ).toHaveAccessibleName("Go Backend");
    await page.goBack();
    await expect(page.locator(".folder-grid")).toBeVisible();
    await page.goForward();
    await expect(
      page.locator(".folder-shared-heading h1"),
    ).toHaveAccessibleName("Go Backend");
    results.push({ state: "browser-back-forward", passed: true });
    const invalid = "00000000-0000-4000-8000-000000000001";
    const missing = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
        `/api/v1/folders/${account.folders.go}/materials/${invalid}`,
    );
    const listed = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname ===
        `/api/v1/library/folders/${account.folders.go}/materials`,
    );
    await page.goto(`${folderURL}?material=${invalid}`);
    expect((await missing).status()).toBe(404);
    expect((await listed).status()).toBe(200);
    await expect(page.locator(".material-row-open").first()).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(out, "missing-material.png") });
    await expect(page.getByRole("alert")).toBeVisible();
    results.push({
      state: "missing-material-error-after-list-load",
      passed: true,
    });
    await page.goto(`${origin}/folders/${invalid}`);
    await expect(
      page.getByRole("link", { name: "My library", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".empty")).toBeVisible();
    await page.getByRole("link", { name: "My library", exact: true }).click();
    await expect(page.locator(".folder-grid")).toBeVisible();
    results.push({ state: "missing-folder-recovery", passed: true });
    expect(errors).toEqual([]);
    completed = true;
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, completed, results, errors }, null, 2),
  );
}
console.log(
  JSON.stringify({ phase, completed, states: results.length, errors }),
);

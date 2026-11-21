import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";

// Run only against the isolated real Go API/database, never against Vite/API fixtures.
test("Atlas real account, folder persistence, appearance and served assets", async ({
  page,
  request,
  baseURL,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await page
    .getByLabel("Username", { exact: true })
    .fill(`atlas${Date.now().toString(36)}`.slice(0, 16));
  await page.getByLabel("Password", { exact: true }).fill("AtlasQA2026!safe");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Folder name").fill("Atlas persisted folder");
  await dialog
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("link", { name: "Atlas persisted folder", exact: true })
    .click();
  await expect(page).toHaveURL(/\/folders\/[^/?#]+$/);
  const folderURL = page.url();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Atlas persisted folder", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Настройки", exact: true }).click();
  await page.getByRole("button", { name: "Тайга", exact: true }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "taiga");
  await page.screenshot({
    path: "test-results/atlas-production-settings.png",
    fullPage: true,
  });
  for (const font of [
    "inter-latin",
    "inter-cyrillic",
    "manrope-latin",
    "manrope-cyrillic",
    "ibm-plex-sans-latin",
    "ibm-plex-sans-cyrillic",
  ]) {
    const response = await request.get(`/atlas-fonts/${font}.woff2`);
    expect(response.status()).toBe(200);
    expect(
      createHash("sha256")
        .update(await response.body())
        .digest("hex"),
    ).toBe(
      createHash("sha256")
        .update(await fs.readFile(`public/atlas-fonts/${font}.woff2`))
        .digest("hex"),
    );
  }
  const index = await request.get("/");
  expect(index.headers()["content-security-policy"]).toContain(
    "default-src 'self'",
  );
  const html = await index.text();
  const files = [
    ...html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+\.(?:js|css))"/g),
  ].map((m) => m[1]);
  expect(files.length).toBeGreaterThan(1);
  for (const path of files) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const disk = await fs.readFile(`dist${path}`);
    expect(
      createHash("sha256")
        .update(await response.body())
        .digest("hex"),
    ).toBe(createHash("sha256").update(disk).digest("hex"));
  }
  await page.goto(folderURL);
  await expect(
    page.getByRole("heading", { name: "Atlas persisted folder", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open profile", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  const denied = await request.get(new URL("/api/v1/library", baseURL).href);
  expect(denied.status()).toBe(401);
  expect(errors).toEqual([]);
});

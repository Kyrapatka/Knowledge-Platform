import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { chromium, expect } from "@playwright/test";
const origin = "http://127.0.0.1:8089";
const phase = process.argv[2] || "final-language-1";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const built = await fs.readFile("web/dist/index.html");
const response = await fetch(origin, {
  headers: { "Cache-Control": "no-cache" },
});
expect(response.status).toBe(200);
const served = Buffer.from(await response.arrayBuffer());
expect(served.equals(built)).toBe(true);
expect(built.toString()).toMatch(/<html lang="ru">/);
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({
  viewport: { width: 375, height: 1000 },
});
const errors = [];
let completed = false;
try {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.locator("form.auth-form")).toHaveAttribute("lang", "en");
  await page.getByLabel("Username", { exact: true }).fill(account.nickname);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator(".folder-card")).toHaveCount(4);
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await page.reload();
  await expect(page.locator(".folder-card")).toHaveCount(4);
  expect(errors).toEqual([]);
  completed = true;
} finally {
  await context.close();
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify(
      {
        phase,
        completed,
        htmlSHA256: createHash("sha256").update(built).digest("hex"),
        servedHTMLMatchesBuild: true,
        applicationLanguage: "ru",
        englishAuthFormLanguage: "en",
        errors,
      },
      null,
      2,
    ),
  );
}
console.log(
  JSON.stringify({ phase, completed, servedHTMLMatchesBuild: true, errors }),
);

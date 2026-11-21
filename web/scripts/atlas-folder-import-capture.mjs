import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
const productionOrigin =
  process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const phase = process.argv[2] || "folder-import-before";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const errors = [],
  measurements = [];
const file = {
  format_version: 1,
  folder: {
    name: "Fidelity imported words",
    template: "english_words",
    description: "Сопоставимый JSON-файл",
  },
  items: [
    { word: "alpha", translation: "альфа" },
    { word: "beta", translation: "бета" },
  ],
};
try {
  for (const width of [320, 375, 420, 768, 1024, 1440])
    for (const app of ["donor", "production"]) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        colorScheme: "dark",
        reducedMotion: "reduce",
      });
      await context.addInitScript(
        ({ app, id }) =>
          localStorage.setItem(
            app === "donor"
              ? "atlas-preferences-v2"
              : `knowledge:appearance:v1:${id}`,
            JSON.stringify({
              themePreset: "graphite",
              appearanceMode: "dark",
              fontFamily: "inter",
              motionMode: "minimal",
              density: "normal",
            }),
          ),
        { app, id: account.userId },
      );
      const page = await context.newPage();
      page.on("pageerror", (e) =>
        errors.push({ app, width, message: e.message }),
      );
      if (app === "production") {
        await page.goto(`${productionOrigin}/`);
        await page
          .getByLabel("Username", { exact: true })
          .fill(account.nickname);
        await page
          .getByLabel("Password", { exact: true })
          .fill(account.password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await page.locator(".atlas-content").waitFor();
      } else await page.goto("http://127.0.0.1:4174/?scenario=normal#library");
      await page.locator(".folder-card").first().waitFor();
      await page
        .getByRole("button", {
          name: app === "donor" ? "Импорт папки" : "Import folder",
          exact: true,
        })
        .click();
      const dialog = page.locator("dialog[open]").last();
      await dialog.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const capture = async (state) => {
        await page.screenshot({
          path: path.join(out, `${app}-${width}-${state}.png`),
          animations: "disabled",
        });
        measurements.push({
          app,
          width,
          state,
          geometry: await dialog.evaluate((n) => {
            const r = n.getBoundingClientRect();
            return {
              x: r.x,
              y: r.y,
              width: r.width,
              height: r.height,
              overflow: n.scrollWidth > n.clientWidth,
            };
          }),
        });
      };
      await capture("file");
      if (phase.includes("states") && [375, 1440].includes(width)) {
        await dialog.locator('input[type="file"]').setInputFiles({
          name: "fidelity-words.json",
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify(file, null, 2)),
        });
        await dialog
          .getByRole("button", {
            name: app === "donor" ? "Проверить файл" : "Check file",
            exact: true,
          })
          .click();
        await dialog.locator(".folder-file-preview").waitFor();
        await capture("review");
        await dialog.locator(".folder-source-editor>summary").click();
        await dialog
          .getByLabel("JSON папки", { exact: true })
          .fill('{"format_version":');
        await dialog
          .getByRole("button", { name: "Проверить изменения", exact: true })
          .click();
        await dialog.getByRole("alert").first().waitFor();
        await capture("error");
      }
      await context.close();
    }
} finally {
  await browser.close();
}
await fs.writeFile(
  path.join(out, "measurements.json"),
  JSON.stringify({ phase, errors, measurements }, null, 2),
);
console.log(JSON.stringify({ phase, snapshots: measurements.length, errors }));

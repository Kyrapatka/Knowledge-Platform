import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const productionOrigin =
  process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const phase = process.argv[2] || "importer-before";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const errors = [],
  measurements = [];
try {
  for (const width of phase.includes("controls")
    ? [375, 1440]
    : [320, 375, 420, 768, 1024, 1440])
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
      }
      await page.goto(
        app === "donor"
          ? "http://127.0.0.1:4174/?scenario=normal#library/folder/en"
          : `${productionOrigin}/folders/${account.folders.en}`,
      );
      await page.locator(".material-v2-row").first().waitFor();
      await page
        .getByRole("button", {
          name: app === "donor" ? "Импорт материалов" : "Import",
          exact: true,
        })
        .click();
      const source =
        app === "donor"
          ? page.locator(".import-input textarea")
          : page.getByLabel("Import source", { exact: true });
      await source.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: path.join(out, `${app}-${width}-input.png`),
        animations: "disabled",
      });
      const measure = async (state) =>
        measurements.push({
          app,
          width,
          state,
          nodes: await page.evaluate(() =>
            [
              "dialog[open]",
              ".layer-head",
              ".layer-body",
              ".dialog-header",
              ".dialog-content",
              ".destination",
              ".steps",
              ".qi-steps",
              ".import-input",
              ".qi-input",
              ".source-input",
              ".qi-source",
              ".import-review",
              ".qi-review",
              ".layer-foot",
              ".qi-footer",
            ].map((selector) => {
              const n = document.querySelector(selector);
              if (!n) return { selector, missing: true };
              const c = getComputedStyle(n),
                r = n.getBoundingClientRect();
              return {
                selector,
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                font: c.font,
                padding: c.padding,
              };
            }),
          ),
          overflow: await page
            .locator("dialog[open]")
            .evaluate((n) => n.scrollWidth > n.clientWidth),
        });
      await measure("input");
      if (
        (phase.includes("states") || phase.includes("controls")) &&
        [375, 1440].includes(width)
      ) {
        await source.fill("alpha — альфа\nbeta — бета");
        await page
          .getByRole("button", {
            name: app === "donor" ? "Проверить" : "Review import",
            exact: true,
          })
          .click();
        await page
          .locator(app === "donor" ? ".import-review" : ".qi-review")
          .waitFor();
        await page.screenshot({
          path: path.join(out, `${app}-${width}-review.png`),
          animations: "disabled",
        });
        await measure("review");
        if (phase.includes("controls") && app === "production") {
          await page.locator(".qi-advanced > summary").click();
          for (const name of [
            "Card difficulty",
            "Duplicate decision",
            "Target card",
          ]) {
            const geometry = await page
              .getByRole("combobox", { name, exact: true })
              .evaluate((control) => {
                const label = control.closest("label");
                const text = [...label.childNodes].find(
                  (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim(),
                );
                const range = document.createRange();
                range.selectNode(text);
                const textRect = range.getBoundingClientRect(),
                  r = control.getBoundingClientRect(),
                  parent = label.getBoundingClientRect();
                return {
                  width: r.width,
                  labelWidth: parent.width,
                  top: r.top,
                  labelBottom: textRect.bottom,
                };
              });
            expect(
              geometry.top - geometry.labelBottom,
              name + " vertical label gap",
            ).toBeGreaterThanOrEqual(5);
            expect(
              Math.abs(geometry.width - geometry.labelWidth),
              name + " field width",
            ).toBeLessThanOrEqual(1);
          }
          const difficulty = page.getByRole("combobox", {
            name: "Card difficulty",
            exact: true,
          });
          await difficulty.click();
          await expect(page.getByRole("listbox")).toBeVisible();
          await page.screenshot({
            path: path.join(out, `${app}-${width}-difficulty-menu.png`),
          });
          await page.getByRole("option", { name: "Hard", exact: true }).click();
          await expect(difficulty).toContainText("Hard");
          await page
            .getByRole("combobox", { name: "Duplicate decision", exact: true })
            .click();
          await expect(page.getByRole("listbox")).toBeVisible();
          await page.screenshot({
            path: path.join(out, `${app}-${width}-duplicate-menu.png`),
          });
          await page
            .getByRole("option", {
              name: "Create even if duplicate exists",
              exact: true,
            })
            .click();
          await page
            .getByRole("combobox", { name: "Target card", exact: true })
            .click();
          await page.getByRole("option", { name: "beta", exact: true }).click();
          await page.screenshot({
            path: path.join(out, `${app}-${width}-advanced-controls.png`),
          });
          await measure("advanced-controls");
        }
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

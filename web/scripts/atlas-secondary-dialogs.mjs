import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const phase = process.argv[2] || "secondary-dialogs-red-1";
const origin = process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const results = [],
  errors = [];
let completed = false;
try {
  const widths = process.env.ATLAS_DIALOG_WIDTHS
    ? process.env.ATLAS_DIALOG_WIDTHS.split(",").map(Number)
    : [320, 375, 420, 768, 1024, 1440];
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${origin}/folders/${account.folders.go}`);
      await page.getByLabel("Username", { exact: true }).fill(account.nickname);
      await page.getByLabel("Password", { exact: true }).fill(account.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.locator(".material-row-open").first()).toBeVisible();
      async function capture(state, title) {
        const dialog = page.getByRole("dialog", { name: title, exact: true });
        await expect(dialog).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: path.join(out, `${state}-${width}.png`),
          animations: "disabled",
        });
        const geometry = await dialog.evaluate((el) => {
          const r = el.getBoundingClientRect(),
            s = getComputedStyle(el);
          const foot = el.querySelector(".layer-foot");
          const fr = foot?.getBoundingClientRect();
          return {
            x: r.x,
            y: r.y,
            width: r.width,
            height: r.height,
            radius: s.borderRadius,
            sourceLayer: el.classList.contains("atlas-editor-fidelity"),
            footerVisible: !fr || (fr.top >= 0 && fr.bottom <= innerHeight),
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
          };
        });
        // Source ordinary layers scroll as a whole on phones; a long metadata
        // form need not show its bottom actions before scrolling. Verify that
        // the actual footer can be reached, without cropping the original shot.
        let footerReachable = geometry.footerVisible;
        if (!footerReachable) {
          await dialog.locator(".layer-foot").scrollIntoViewIfNeeded();
          footerReachable = await dialog
            .locator(".layer-foot")
            .evaluate((el) => {
              const r = el.getBoundingClientRect();
              const d = el.closest("dialog").getBoundingClientRect();
              return (
                r.top >= Math.max(d.top, 0) &&
                r.bottom <= Math.min(d.bottom, innerHeight)
              );
            });
          await page.screenshot({
            path: path.join(out, `${state}-${width}-footer.png`),
            animations: "disabled",
          });
        }
        results.push({
          viewportWidth: width,
          state,
          ...geometry,
          footerReachable,
        });
        if (phase.includes("green")) {
          expect(geometry.sourceLayer).toBe(true);
          expect(footerReachable).toBe(true);
          expect(geometry.overflow).toBe(false);
          expect(geometry.width).toBeLessThanOrEqual(width);
        }
        await dialog
          .getByRole("button", { name: "Close dialog", exact: true })
          .click();
        await expect(dialog).not.toBeVisible();
      }
      const material = await page
        .locator("[data-material-id]")
        .first()
        .getAttribute("data-material-id");
      await page.goto(
        `${origin}/folders/${account.folders.go}?material=${material}`,
      );
      await capture("details", "Material details");
      await page.goto(
        `${origin}/folders/${account.folders.go}?material=${material}`,
      );
      await page
        .getByRole("button", { name: "Copy question", exact: true })
        .click();
      await capture("copy", "Copy question");
      await page.goto(`${origin}/folders/${account.folders.go}`);
      await page.locator(".material-row-checkbox").first().check();
      const toolbar = page.getByRole("region", {
        name: "Material bulk actions",
      });
      await toolbar.getByRole("button", { name: "Copy", exact: true }).click();
      await capture("bulk-copy", "Copy selected materials");
      if (width <= 600) {
        const more = toolbar.getByRole("combobox", {
          name: "More material actions",
        });
        if (await more.evaluate((el) => el.tagName === "SELECT"))
          await more.selectOption("metadata");
        else {
          await more.click();
          await page
            .getByRole("option", { name: "Edit metadata", exact: true })
            .click();
        }
      } else
        await toolbar
          .getByRole("button", { name: "Edit metadata", exact: true })
          .click();
      await capture("bulk-metadata", "Edit selected metadata");
      await page
        .getByRole("button", { name: "Clear selection", exact: true })
        .click();
      await page.getByLabel("Настройки папки", { exact: true }).click();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(page.getByLabel("Pool size", { exact: true })).toBeVisible();
      await capture("plan", "Learning settings");
      await page.getByLabel("Настройки папки", { exact: true }).click();
      await page
        .getByRole("button", { name: "Delete folder", exact: true })
        .click();
      await capture("delete", "Delete “Go Backend”?");
      await page
        .getByRole("button", { name: "Поиск по папкам", exact: true })
        .click();
      await capture("search", "Поиск по папкам");
      if (width <= 700)
        await page
          .getByRole("button", { name: "Открыть меню", exact: true })
          .click();
      await page
        .getByRole("button", { name: "Open profile", exact: true })
        .click();
      await capture("profile", "Your workspace");
      await page.goto(`${origin}/`);
      await page
        .getByRole("button", { name: "Создать секцию", exact: true })
        .click();
      await capture("section", "New section");
      await page.goto(`${origin}/interview`);
      await page
        .getByRole("button", { name: "Import question bank", exact: true })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Import selected subjects",
          exact: true,
        }),
      ).toBeVisible();
      await capture("bank", "Your backend interview bank");
      await page
        .getByRole("button", { name: "Concept dictionary", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Save concept", exact: true }),
      ).toBeVisible();
      await capture("concepts", "Concept dictionary");
    } finally {
      await context.close();
    }
  }
  expect(errors).toEqual([]);
  completed = true;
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

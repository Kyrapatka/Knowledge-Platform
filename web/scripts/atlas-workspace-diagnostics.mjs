import fs from "node:fs/promises";
import { chromium } from "@playwright/test";
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const result = [];
const settings = process.argv.includes("--settings");
for (const app of ["donor", "production"]) {
  const context = await browser.newContext({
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
  if (app === "production") {
    await page.goto("http://127.0.0.1:8088/");
    await page.getByLabel("Username", { exact: true }).fill(account.nickname);
    await page.getByLabel("Password", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.locator(".atlas-content").waitFor();
    await page.evaluate(
      ({ id, folders }) =>
        localStorage.setItem(
          `knowledge:library-preferences:${id}`,
          JSON.stringify({
            version: 1,
            sort: "created",
            favoritesFirst: false,
            categories: [{ id: "dev", name: "Разработка", collapsed: false }],
            folders: { [folders.go]: { categoryId: "dev", color: "green" } },
            defaultCopyFolderId: null,
            recentCopyTargets: [],
          }),
        ),
      { id: account.userId, folders: account.folders },
    );
  }
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(
      app === "donor"
        ? `http://127.0.0.1:4174/?scenario=normal#${settings ? "settings" : "library/folder/go"}`
        : `http://127.0.0.1:8088/${settings ? "settings" : `folders/${account.folders.go}`}`,
    );
    await page
      .locator(settings ? ".appearance-preview" : ".material-v2-row")
      .first()
      .waitFor();
    result.push({
      app,
      width,
      nodes: await page.evaluate(
        (settings) =>
          (settings
            ? [
                ".settings-nav",
                ".settings-nav button",
                ".settings-nav button.active",
                ".settings-content",
                ".appearance-grid",
                ".appearance-preview",
                ".appearance-preview .rating-row",
                ".appearance-preview .rating-row .btn",
                ".saturation-control input",
                ".curated-themes button",
                ".curated-themes .palette-thumbnail",
                ".font-choices button",
                ".learning-preview-tilt .answer-content",
                ".sidebar nav a:last-child",
                ".atlas-nav a:last-child",
                ".topbar .theme-picker-trigger",
                ".atlas-topbar .theme-picker-trigger",
              ]
            : [
                ".page-header",
                ".page-header>div:first-child",
                ".page-header>.inline-actions",
                ".page-header p",
                ".folder-breadcrumb ol",
                ".folder-current",
                ".folder-shared-heading",
                ".folder-symbol",
                "h1",
                ".toolbar",
                ".material-controls",
                ".material-controls-note",
                ".material-collection",
                ".material-v2-row",
                ".material-row-open",
                ".material-main strong",
                ".material-main small",
              ]
          ).map((selector) => {
            const el = document.querySelector(selector);
            if (!el) return { selector, missing: true };
            const c = getComputedStyle(el),
              r = el.getBoundingClientRect();
            const matching = [];
            function walk(rules) {
              for (const rule of rules) {
                if (rule.media && !matchMedia(rule.conditionText).matches)
                  continue;
                if (rule.selectorText) {
                  try {
                    if (el.matches(rule.selectorText))
                      matching.push({
                        selector: rule.selectorText,
                        css: rule.style.cssText,
                      });
                  } catch {}
                } else if (rule.cssRules) walk(rule.cssRules);
              }
            }
            for (const sheet of document.styleSheets) {
              try {
                walk(sheet.cssRules);
              } catch {}
            }
            return {
              selector,
              x: r.x,
              y: r.y,
              width: r.width,
              height: r.height,
              display: c.display,
              font: c.font,
              lineHeight: c.lineHeight,
              margin: c.margin,
              padding: c.padding,
              gap: c.gap,
              flex: c.flex,
              basis: c.flexBasis,
              color: c.color,
              background: c.backgroundColor,
              matching,
            };
          }),
        settings,
      ),
    });
  }
  await context.close();
}
await browser.close();
await fs.writeFile(
  `tmp/fidelity/${settings ? "settings" : "workspace"}-diagnostics.json`,
  JSON.stringify(result, null, 2),
);
console.log(
  "Workspace computed styles recorded for both applications at 375/1440.",
);

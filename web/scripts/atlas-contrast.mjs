import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "contrast-final-1";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const results = [],
  errors = [],
  failures = [];
try {
  for (const app of ["donor", "production"]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      reducedMotion: "reduce",
      colorScheme: "dark",
    });
    try {
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push({ app, message: e.message }));
      if (app === "donor")
        await page.goto("http://127.0.0.1:4174/?scenario=normal#settings");
      else {
        await page.goto("http://127.0.0.1:8089/");
        await page
          .getByLabel("Username", { exact: true })
          .fill(account.nickname);
        await page
          .getByLabel("Password", { exact: true })
          .fill(account.password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await page.locator(".folder-grid").waitFor();
        await page.goto("http://127.0.0.1:8089/settings");
      }
      await page.locator(".appearance-grid").waitFor();
      for (const palette of [
        "Чёрная",
        "Графит",
        "Тайга",
        "Янтарь",
        "Nord",
        "Tokyo Night",
        "Белая",
      ]) {
        await page.getByRole("button", { name: palette, exact: true }).click();
        for (const mode of ["dark", "light"]) {
          await page.locator(`.theme-option.${mode}`).click();
          const sample = await page.evaluate(() => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            const rgba = (color) => {
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = color;
              ctx.fillRect(0, 0, 1, 1);
              const v = [...ctx.getImageData(0, 0, 1, 1).data];
              return [v[0], v[1], v[2], v[3] / 255];
            };
            const blend = (fg, bg) => [
              ...fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3])),
              1,
            ];
            const luminance = (rgb) =>
              rgb
                .slice(0, 3)
                .map((v) => v / 255)
                .map((v) =>
                  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
                )
                .reduce(
                  (sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i],
                  0,
                );
            const ratio = (a, b) => {
              const x = luminance(a),
                y = luminance(b);
              return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
            };
            const background = (node) => {
              const chain = [];
              for (let n = node; n; n = n.parentElement) chain.unshift(n);
              return chain.reduce(
                (bg, n) => blend(rgba(getComputedStyle(n).backgroundColor), bg),
                [255, 255, 255, 1],
              );
            };
            const texts = [
              "h1",
              ".appearance-grid h3",
              ".settings-section > p",
              ".palette-trigger:not(.icon-btn)",
              ".theme-option.chosen",
              ".preview-selected",
            ].map((selector) => {
              const node = document.querySelector(selector);
              if (!node) return { selector, missing: true };
              const bg = background(node),
                fg = blend(rgba(getComputedStyle(node).color), bg);
              return {
                selector,
                foreground: fg,
                background: bg,
                ratio: ratio(fg, bg),
              };
            });
            const node = document.querySelector(".select-control"),
              bg = background(node),
              border = blend(rgba(getComputedStyle(node).borderTopColor), bg);
            return {
              actualPalette: document.documentElement.dataset.palette,
              actualMode: document.documentElement.dataset.mode,
              texts,
              border: {
                selector: ".select-control",
                color: border,
                background: bg,
                ratio: ratio(border, bg),
              },
            };
          });
          results.push({
            app,
            requestedPalette: palette,
            requestedMode: mode,
            ...sample,
          });
          for (const text of sample.texts)
            if (text.missing || text.ratio < 4.5)
              failures.push({ app, palette, mode, ...text });
          if (sample.border.ratio < 3)
            failures.push({ app, palette, mode, ...sample.border });
        }
      }
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify(
      {
        phase,
        scope:
          "Measured default text samples and Select boundary on actual theme UI changes; alpha colors are composited through actual ancestor backgrounds. Not a full WCAG conformance audit or all custom-color combinations.",
        results,
        errors,
        failures,
      },
      null,
      2,
    ),
  );
}
console.log(
  JSON.stringify({ phase, states: results.length, errors, failures }),
);
expect(errors).toEqual([]);
expect(failures).toEqual([]);

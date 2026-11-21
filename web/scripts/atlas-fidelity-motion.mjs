import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
const root = path.resolve(import.meta.dirname, "../..");
const output = path.join(
  root,
  "docs/atlas-migration/visual-evidence",
  process.argv[2] || "library-motion",
);
await fs.mkdir(output, { recursive: true });
const account = JSON.parse(
  await fs.readFile(path.join(root, "tmp/fidelity/account.json"), "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const app of ["donor", "production"]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      colorScheme: "dark",
      reducedMotion: "no-preference",
      recordVideo: { dir: path.join(output, app) },
    });
    const page = await context.newPage();
    if (app === "production") {
      await page.goto("http://127.0.0.1:8088/");
      await page
        .getByRole("button", { name: "Sign in", exact: true })
        .waitFor();
      await page.getByLabel("Username", { exact: true }).fill(account.nickname);
      await page.getByLabel("Password", { exact: true }).fill(account.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.locator(".folder-grid").waitFor();
      await page.evaluate((account) => {
        const key = `knowledge:appearance:v1:${account.userId}`;
        const p = JSON.parse(localStorage.getItem(key) || "{}");
        localStorage.setItem(
          key,
          JSON.stringify({ ...p, motionMode: "balanced", libraryView: "grid" }),
        );
      }, account);
      await page.reload();
    } else {
      await page.addInitScript(() => {
        localStorage.setItem(
          "atlas-preferences-v2",
          JSON.stringify({
            themePreset: "graphite",
            appearanceMode: "dark",
            fontFamily: "inter",
            motionMode: "balanced",
            density: "normal",
          }),
        );
        localStorage.setItem("atlas-library-view-v2", "comfortable");
      });
      await page.goto("http://127.0.0.1:4174/?scenario=normal#library");
    }
    await page.locator(".folder-grid").waitFor();
    await page.evaluate(async () => document.fonts.ready);
    const samples = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const rows = [],
            start = performance.now();
          const read = () =>
            Array.from(
              document.querySelectorAll(".folder-grid>[data-layout-id]"),
            ).map((n) => {
              const r = n.getBoundingClientRect();
              return { x: r.x, y: r.y, width: r.width, height: r.height };
            });
          const before = read();
          document.querySelector('button[aria-label="Список"]').click();
          function frame(now) {
            rows.push({
              t: now - start,
              rects: read(),
              animations: document.getAnimations().length,
              gooey: !!document.querySelector(".gooey-surface-layer"),
              textFilter: getComputedStyle(
                document.querySelector(".folder-card-copy"),
              ).filter,
            });
            if (now - start < 1000) requestAnimationFrame(frame);
            else resolve({ before, frames: rows });
          }
          requestAnimationFrame(frame);
        }),
    );
    await fs.writeFile(
      path.join(output, `${app}-frames.json`),
      JSON.stringify(samples, null, 2),
    );
    await page.screenshot({
      path: path.join(output, `${app}-list-final.png`),
      fullPage: true,
    });
    if (!samples.frames.some((f) => f.animations > 0))
      throw Error(app + " did not animate");
    const startWidth = samples.before[0]?.width,
      endWidth = samples.frames.at(-1).rects[0]?.width;
    if (
      !samples.frames.some(
        (f) =>
          f.rects[0]?.width > Math.min(startWidth, endWidth) + 2 &&
          f.rects[0]?.width < Math.max(startWidth, endWidth) - 2,
      )
    )
      throw Error(app + " has no intermediate geometry");
    if (samples.frames.some((f) => f.textFilter !== "none"))
      throw Error(app + " filtered readable text");
    await context.close();
    console.log(
      `${app}: ${samples.frames.length} sampled frames, motion observed, text filter none`,
    );
  }
} finally {
  await browser.close();
}

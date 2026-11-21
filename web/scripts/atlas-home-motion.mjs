import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "home-motion-final-1";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const results = [],
  errors = [];
try {
  for (const width of [375, 1440])
    for (const app of ["donor", "production"]) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        colorScheme: "dark",
        recordVideo: { dir: path.join(out, `${app}-${width}`) },
      });
      try {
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
                motionMode: "balanced",
              }),
            ),
          { app, id: account.userId },
        );
        const page = await context.newPage();
        page.on("pageerror", (e) =>
          errors.push({ app, width, message: e.message }),
        );
        if (app === "donor")
          await page.goto("http://127.0.0.1:4174/?scenario=normal#home");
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
          await page.goto("http://127.0.0.1:8089/home");
        }
        const host = page.locator(".hp-statistics"),
          periods = host.getByRole("group", {
            name: "Период Home",
            exact: true,
          });
        await expect(periods.getByRole("button")).toHaveCount(2);
        await page.evaluate(() => document.fonts.ready);
        const sample = async (state, action) => {
          await page.evaluate(() => {
            window.__homeFrames = new Promise((resolve) =>
              document.addEventListener(
                "pointerdown",
                () => {
                  const frames = [],
                    start = performance.now();
                  function tick(now) {
                    const host = document.querySelector(".hp-statistics"),
                      svg = host?.querySelector(".hp-chart>svg"),
                      outgoing = host?.querySelector(".hp-chart-outgoing"),
                      metrics = host?.querySelector(".hp-metrics");
                    frames.push({
                      time: now - start,
                      svgOpacity: svg && getComputedStyle(svg).opacity,
                      outgoing: !!outgoing,
                      metricsOpacity:
                        metrics && getComputedStyle(metrics).opacity,
                      animations:
                        host
                          ?.getAnimations({ subtree: true })
                          .filter((a) => a.playState === "running")
                          .map((a) => ({
                            duration: a.effect.getTiming().duration,
                            easing: a.effect.getTiming().easing,
                          })) || [],
                    });
                    if (now - start < 750) requestAnimationFrame(tick);
                    else resolve(frames);
                  }
                  requestAnimationFrame(tick);
                },
                { once: true, capture: true },
              ),
            );
          });
          await action();
          const frames = await page.evaluate(() => window.__homeFrames);
          await fs.writeFile(
            path.join(out, `${app}-${width}-${state}.json`),
            JSON.stringify(frames, null, 2),
          );
          results.push({
            app,
            width,
            state,
            frames: frames.length,
            source400ms: frames.some((f) =>
              f.animations.some((a) => a.duration === 400),
            ),
            incomingIntermediate: frames.filter(
              (f) => +f.svgOpacity > 0 && +f.svgOpacity < 0.99,
            ).length,
            outgoingFrames: frames.filter((f) => f.outgoing).length,
            metricsIntermediate: frames.filter(
              (f) => +f.metricsOpacity > 0.34 && +f.metricsOpacity < 0.99,
            ).length,
          });
          return frames;
        };
        const frames = await sample("today", () =>
          periods.getByRole("button", { name: "Сегодня", exact: true }).click(),
        );
        expect(
          frames.some((f) => f.animations.some((a) => a.duration === 400)),
        ).toBe(true);
        expect(
          frames.some((f) => +f.svgOpacity > 0 && +f.svgOpacity < 0.99),
        ).toBe(true);
        expect(frames.some((f) => f.outgoing)).toBe(true);
        expect(
          frames.some(
            (f) => +f.metricsOpacity > 0.34 && +f.metricsOpacity < 0.99,
          ),
        ).toBe(true);
        await expect(host.locator(".hp-chart-outgoing")).toHaveCount(0);
        for (const name of ["Текущая сессия", "Сегодня", "Текущая сессия"])
          await periods.getByRole("button", { name, exact: true }).click();
        await expect(host.locator(".hp-chart-outgoing")).toHaveCount(0);
        await page.emulateMedia({ reducedMotion: "reduce" });
        const quiet = await sample("reduced-today", () =>
          periods.getByRole("button", { name: "Сегодня", exact: true }).click(),
        );
        expect(quiet.every((f) => !f.animations.length && !f.outgoing)).toBe(
          true,
        );
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await periods
          .getByRole("button", { name: "Текущая сессия", exact: true })
          .click();
        if (width <= 700)
          await page
            .getByRole("button", { name: "Открыть меню", exact: true })
            .click();
        await page
          .getByRole(app === "donor" ? "button" : "link", {
            name: app === "donor" ? "Библиотека" : "My library",
            exact: true,
          })
          .click();
        await expect(page.locator(".hp-chart-outgoing")).toHaveCount(0);
        await expect(page.locator(".folder-grid")).toBeVisible();
        results.push({
          app,
          width,
          state: "rapid-reduced-unmount",
          orphanedCharts: 0,
        });
      } finally {
        await context.close();
      }
    }
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, results, errors }, null, 2),
  );
}
console.log(JSON.stringify({ phase, states: results.length, errors }));
expect(errors).toEqual([]);

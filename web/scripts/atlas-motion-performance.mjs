import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const phase = process.argv[2] || "motion-performance-final-1";
const origin = process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
const results = [],
  errors = [];
try {
  for (const app of ["donor", "production"]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      colorScheme: "dark",
    });
    try {
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push({ app, message: e.message }));
      if (app === "donor") {
        await context.addInitScript(() =>
          localStorage.setItem(
            "atlas-preferences-v2",
            JSON.stringify({
              themePreset: "graphite",
              appearanceMode: "dark",
              fontFamily: "inter",
              motionMode: "balanced",
            }),
          ),
        );
        await page.goto("http://127.0.0.1:4174/?scenario=large#library");
      } else {
        await page.goto(`${origin}/`);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .waitFor();
        const auth = await page.evaluate(async () => {
          const r = await fetch("/api/v1/auth/browser/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nickname: `perf${Date.now().toString(36)}`,
              password: "MotionQA2026!",
            }),
          });
          if (!r.ok) throw Error(`QA registration ${r.status}`);
          return r.json();
        });
        const headers = { Authorization: `Bearer ${auth.access_token}` };
        for (let index = 0; index < 100; index++) {
          const r = await page.request.post(`${origin}/api/v1/folders`, {
            headers,
            data: {
              title: `${index + 1}. ${index % 2 ? "Архитектура распределённых систем и базы данных" : "Learning workspace"}`,
              template_key: "english_words",
            },
          });
          expect(r.status()).toBe(201);
        }
        await page.evaluate(
          (id) =>
            localStorage.setItem(
              `knowledge:appearance:v1:${id}`,
              JSON.stringify({
                themePreset: "graphite",
                appearanceMode: "dark",
                fontFamily: "inter",
                motionMode: "balanced",
              }),
            ),
          auth.user.id,
        );
        await page.reload();
      }
      await expect(page.locator(".folder-card")).toHaveCount(100);
      await page.evaluate(() => document.fonts.ready);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: 1000 });
        const first = await page
          .locator(".folder-card")
          .first()
          .elementHandle();
        await page.evaluate(() => {
          window.__performanceProbe = new Promise((resolve) => {
            document.addEventListener(
              "pointerdown",
              () => {
                const start = performance.now(),
                  frames = [],
                  longTasks = [];
                const observer = new PerformanceObserver((list) =>
                  longTasks.push(
                    ...list.getEntries().map((e) => ({
                      start: e.startTime - start,
                      duration: e.duration,
                    })),
                  ),
                );
                observer.observe({ type: "longtask", buffered: false });
                function tick(now) {
                  frames.push(now - start);
                  if (now - start < 1800) requestAnimationFrame(tick);
                  else {
                    observer.disconnect();
                    resolve({ frames, longTasks });
                  }
                }
                requestAnimationFrame(tick);
              },
              { once: true, capture: true },
            );
          });
        });
        await page.getByRole("button", { name: "Список", exact: true }).click();
        const sample = await page.evaluate(() => window.__performanceProbe);
        await expect(page.locator(".folder-card")).toHaveCount(100);
        expect(
          await page
            .locator(".folder-card")
            .first()
            .evaluate((node, old) => node === old, first),
        ).toBe(true);
        const intervals = sample.frames
          .slice(1)
          .map((value, index) => value - sample.frames[index]);
        const ordered = [...intervals].sort((a, b) => a - b);
        const blurred = await page
          .locator(".folder-card strong")
          .evaluateAll((nodes) =>
            nodes.some((node) => {
              for (let n = node; n; n = n.parentElement)
                if (/blur\(|url\(/.test(getComputedStyle(n).filter))
                  return true;
              return false;
            }),
          );
        expect(blurred).toBe(false);
        results.push({
          app,
          width,
          cpuThrottle: 4,
          folders: 100,
          state: "grid-to-list",
          frames: sample.frames,
          firstFrameLatencyMs: sample.frames[0],
          p50FrameGapMs: ordered[Math.floor(ordered.length * 0.5)],
          p95FrameGapMs: ordered[Math.floor(ordered.length * 0.95)],
          maxFrameGapMs: Math.max(...intervals),
          longTasks: sample.longTasks,
        });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.getByRole("button", { name: "Сетка", exact: true }).click();
        await expect(page.locator(".folder-card")).toHaveCount(100);
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                document
                  .querySelector(".folder-grid")
                  .getAnimations({ subtree: true })
                  .filter((a) => a.playState === "running").length,
            ),
          )
          .toBe(0);
        results.push({
          app,
          width,
          cpuThrottle: 4,
          folders: 100,
          state: "reduced-grid",
          runningAnimations: 0,
        });
        await page.screenshot({ path: path.join(out, `${app}-${width}.png`) });
        await page.emulateMedia({ reducedMotion: "no-preference" });
      }
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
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
        note: "Real RAF timestamps under CDP4x CPU throttle, not a synthetic FPS guarantee. Production has100 real persisted folders; donor uses its100-owned-folder large fixture. Long-task and frame-gap values are measurements for this host only.",
        results,
        errors,
      },
      null,
      2,
    ),
  );
}
console.log(JSON.stringify({ phase, states: results.length, errors }));
expect(errors).toEqual([]);

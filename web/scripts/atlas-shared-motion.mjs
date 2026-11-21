import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "shared-motion-red-1";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" }),
  results = [],
  errors = [],
  failures = [];
try {
  for (const width of [375, 1440])
    for (const app of ["donor", "production"]) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
        colorScheme: "dark",
        reducedMotion: "no-preference",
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
                density: "normal",
              }),
            ),
          { app, id: account.userId },
        );
        const page = await context.newPage();
        page.on("pageerror", (e) =>
          errors.push({ app, width, message: e.message }),
        );
        const library =
          app === "donor"
            ? "http://127.0.0.1:4174/?scenario=normal#library"
            : "http://127.0.0.1:8089/";
        await page.goto(library);
        if (app === "production") {
          await page
            .getByLabel("Username", { exact: true })
            .fill(account.nickname);
          await page
            .getByLabel("Password", { exact: true })
            .fill(account.password);
          await page
            .getByRole("button", { name: "Sign in", exact: true })
            .click();
        }
        await page.locator(".folder-grid").waitFor();
        await page.evaluate(() => document.fonts.ready);
        const start = async (selector, event = "pointerdown") =>
          page.evaluate(
            ({ selector, event }) => {
              window.__motionProbe = new Promise((resolve) => {
                document.addEventListener(
                  event,
                  () => {
                    const frames = [],
                      start = performance.now();
                    function tick(now) {
                      const node = document.querySelector(selector),
                        s = node && getComputedStyle(node),
                        r = node?.getBoundingClientRect(),
                        text = node?.querySelector(".dropdown-roll,.wind-char");
                      const blurredAncestors = [];
                      for (
                        let parent = text;
                        parent;
                        parent = parent.parentElement
                      ) {
                        const filter = getComputedStyle(parent).filter;
                        if (/blur\(|url\(/.test(filter))
                          blurredAncestors.push(filter);
                      }
                      const windMoved =
                        node?.tagName === "H2" &&
                        [...node.querySelectorAll(".wind-char")].some(
                          (letter) => {
                            const transform =
                              getComputedStyle(letter).transform;
                            return (
                              transform !== "none" &&
                              !new DOMMatrixReadOnly(transform).isIdentity
                            );
                          },
                        );
                      frames.push({
                        time: now - start,
                        present: !!node,
                        rect: r?.toJSON(),
                        opacity: s?.opacity,
                        transform: s?.transform,
                        radius: s?.borderRadius,
                        background: s?.backgroundColor,
                        windMoved: !!windMoved,
                        blurredAncestors,
                        textTransform: text && getComputedStyle(text).transform,
                        textFilter: text && getComputedStyle(text).filter,
                        highlight: node
                          ?.querySelector(".dropdown-highlight")
                          ?.getBoundingClientRect()
                          .toJSON(),
                        animations:
                          node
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
                    tick(start);
                  },
                  { once: true, capture: true },
                );
              });
              return true;
            },
            { selector, event },
          );
        const collect = async (state) => {
          const frames = await page.evaluate(() => window.__motionProbe);
          await fs.writeFile(
            path.join(out, `${app}-${width}-${state}.json`),
            JSON.stringify(frames, null, 2),
          );
          results.push({
            app,
            width,
            state,
            frames: frames.length,
            moving: frames.filter((f) => f.animations.length).length,
            windFrames: frames.filter((f) => f.windMoved).length,
            background: frames.at(-1)?.background,
            radius: frames.at(-1)?.radius,
            timings: [
              ...new Set(
                frames.flatMap((frame) =>
                  frame.animations.map((a) => `${a.duration}/${a.easing}`),
                ),
              ),
            ].sort(),
            intermediateOpacity: frames.filter(
              (f) => Number(f.opacity) > 0 && Number(f.opacity) < 0.99,
            ).length,
          });
          return frames;
        };
        await start(".folder-bookmark svg");
        await page.locator(".folder-bookmark").first().click();
        const favorite = await collect("favorite-press");
        if (!favorite.some((f) => f.animations.some((a) => a.duration === 180)))
          failures.push(
            `${app}/${width} bookmark has no source tactile feedback`,
          );
        await start(".library-tabs .motion-selection-indicator");
        await page
          .locator(".library-tabs")
          .getByRole("button", { name: "Избранное", exact: true })
          .click();
        const tabSlide = await collect("library-tab-slide");
        if (
          new Set(
            tabSlide
              .filter((frame) => frame.rect)
              .map((frame) => Math.round(frame.rect.x)),
          ).size < 3
        )
          failures.push(`${app}/${width} library tab highlight did not slide`);
        await page
          .locator(".library-tabs")
          .getByRole("button", { name: "Мои", exact: true })
          .click();
        const sort = page.getByRole("combobox", {
          name: app === "donor" ? "Сортировка папок" : "Sort folders",
          exact: true,
        });
        await start(".dropdown-motion");
        await sort.click();
        const opened = await collect("dropdown-open");
        if (
          !opened.some(
            (f) =>
              f.animations.length &&
              f.textTransform &&
              f.textTransform !== "none",
          )
        )
          failures.push(`${app}/${width} dropdown text did not move`);
        if (opened.some((f) => f.textFilter && f.textFilter !== "none"))
          failures.push(`${app}/${width} filtered text`);
        await page.screenshot({
          path: path.join(out, `${app}-${width}-dropdown.png`),
        });
        await start(".dropdown-motion", "keydown");
        await sort.press("End");
        const slide = await collect("dropdown-highlight");
        if (
          new Set(
            slide
              .filter((f) => f.highlight)
              .map((f) => Math.round(f.highlight.y * 10)),
          ).size < 3
        )
          failures.push(`${app}/${width} highlight did not slide`);
        await start(".dropdown-motion", "keydown");
        await sort.press("Escape");
        await collect("dropdown-close");
        await expect(page.locator(".dropdown-motion")).toHaveCount(0);
        await expect(sort).toBeFocused();
        // Rapid interruption must settle to one usable control without stale portals.
        for (let i = 0; i < 3; i++) {
          await sort.click();
          await sort.press("Escape");
        }
        await expect(page.locator(".dropdown-motion")).toHaveCount(0);
        await expect(sort).toBeFocused();
        const create = page.getByRole("button", {
          name: app === "donor" ? "Создать папку" : "Create folder",
          exact: true,
        });
        await start("dialog[open]");
        await create.click();
        await collect("editor-open");
        await expect(page.getByRole("dialog")).toBeVisible();
        await start("dialog[open] .layer-head h2", "pointermove");
        const title = await page
          .locator("dialog[open] .layer-head h2 .wind-visual")
          .boundingBox();
        await page.mouse.move(
          title.x + title.width / 2,
          title.y + title.height / 2,
        );
        const wind = await collect("editor-title-hover");
        if (!wind.some((frame) => frame.windMoved))
          failures.push(
            `${app}/${width} editor title does not react to the pointer`,
          );
        if (wind.some((frame) => frame.blurredAncestors.length))
          failures.push(`${app}/${width} editor title has blurred text`);
        await start(".carousel-visual-selection > .motion-selection-indicator");
        await page
          .locator(".carousel-choices")
          .getByRole("button", { name: /^Включено/ })
          .click();
        const carousel = await collect("carousel-choice-slide");
        if (
          new Set(
            carousel
              .filter((frame) => frame.rect)
              .map((frame) => Math.round(frame.rect.x)),
          ).size < 3
        )
          failures.push(`${app}/${width} carousel selection did not slide`);
        await page
          .locator(".carousel-choices")
          .getByRole("button", { name: /^Наследовать/ })
          .click();
        await page.mouse.move(0, 0);
        await page.waitForTimeout(500);
        await page.screenshot({
          path: path.join(out, `${app}-${width}-editor.png`),
        });
        await start("dialog[open]");
        // All choices above are disposable UI drafts; explicitly discard them.
        page.once("dialog", (dialog) => dialog.accept());
        await page
          .getByRole("dialog")
          .getByRole("button", {
            name: app === "donor" ? "Закрыть окно" : "Close dialog",
            exact: true,
          })
          .click();
        const closed = await collect("editor-close");
        if (
          !closed.some((f) => Number(f.opacity) > 0 && Number(f.opacity) < 0.99)
        )
          failures.push(
            `${app}/${width} editor vanished without the source exit motion`,
          );
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(create).toBeFocused();
        await page.emulateMedia({ reducedMotion: "reduce" });
        await start(".dropdown-motion");
        await sort.click();
        const quiet = await collect("reduced-dropdown");
        if (quiet.some((f) => f.animations.length))
          failures.push(`${app}/${width} reduced dropdown still animates`);
        await sort.press("Escape");
        await expect(page.locator(".dropdown-motion")).toHaveCount(0);
        await create.click();
        await page
          .getByRole("dialog")
          .getByRole("button", {
            name: app === "donor" ? "Закрыть окно" : "Close dialog",
            exact: true,
          })
          .click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(create).toBeFocused();
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await sort.click();
        const pendingBefore = await page
          .locator(".dropdown-motion")
          .evaluate(
            (n) =>
              n
                .getAnimations({ subtree: true })
                .filter((a) => a.playState === "running").length,
          );
        if (!pendingBefore)
          failures.push(
            `${app}/${width} interruption did not start during motion`,
          );
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.waitForFunction(() =>
          document
            .querySelector(".dropdown-motion")
            ?.getAnimations({ subtree: true })
            .every((a) => a.playState !== "running"),
        );
        results.push({
          app,
          width,
          state: "reduced-midflight",
          pendingBefore,
          pendingAfter: 0,
        });
        await sort.press("Escape");
        await expect(page.locator(".dropdown-motion")).toHaveCount(0);
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await sort.click();
        await start(".dropdown-motion");
        if (width <= 700)
          await page
            .getByRole("button", { name: "Открыть меню", exact: true })
            .click();
        await page
          .getByRole(app === "donor" ? "button" : "link", {
            name: "Главная",
            exact: true,
          })
          .click();
        const unmount = await collect("route-unmount");
        await page.locator(".home-v1").waitFor();
        await expect(page.locator(".dropdown-motion")).toHaveCount(0);
        if (unmount.at(-1).present)
          failures.push(
            `${app}/${width} kept an orphaned dropdown after navigation`,
          );
      } finally {
        await context.close();
      }
    }
} finally {
  await browser.close();
  for (const width of [375, 1440]) {
    for (const state of ["library-tab-slide", "carousel-choice-slide"]) {
      const source = results.find(
        (row) =>
          row.app === "donor" && row.width === width && row.state === state,
      );
      const current = results.find(
        (row) =>
          row.app === "production" &&
          row.width === width &&
          row.state === state,
      );
      if (source?.background !== current?.background)
        failures.push(`${state} ${width} background differs from the source`);
      if (source?.radius !== current?.radius)
        failures.push(`${state} ${width} radius differs from the source`);
      if (JSON.stringify(source?.timings) !== JSON.stringify(current?.timings))
        failures.push(`${state} ${width} timing differs from the source`);
    }
  }
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, results, errors, failures }, null, 2),
  );
}
console.log(JSON.stringify({ phase, results, errors, failures }));
expect(errors).toEqual([]);
expect(failures).toEqual([]);

import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const productionOrigin =
  process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const phase = process.argv[2] || "focus-states-1";
const motion = phase.includes("motion");
const orientation = phase.includes("orientation");
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const sourceAccount = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const fixtureFile = `tmp/fidelity/${phase}-account.json`;
let account;
try {
  account = JSON.parse(await fs.readFile(fixtureFile, "utf8"));
} catch {
  const seed = await browser.newContext();
  try {
    const login = await seed.request.post(
      `${productionOrigin}/api/v1/auth/browser/login`,
      {
        headers: { Origin: `${productionOrigin}` },
        data: {
          nickname: sourceAccount.nickname,
          password: sourceAccount.password,
        },
      },
    );
    if (!login.ok()) throw Error("QA source login " + login.status());
    const sourceHeaders = {
      Authorization: `Bearer ${(await login.json()).access_token}`,
    };
    const nickname = `fc${Date.now().toString(36)}`,
      password = "FocusCapture2026!";
    const registered = await seed.request.post(
      `${productionOrigin}/api/v1/auth/browser/register`,
      {
        headers: { Origin: `${productionOrigin}` },
        data: { nickname, password },
      },
    );
    if (!registered.ok())
      throw Error("QA fixture registration " + registered.status());
    const auth = await registered.json(),
      headers = { Authorization: `Bearer ${auth.access_token}` };
    account = { nickname, password, userId: auth.user.id, folders: {} };
    for (const key of ["en", "go"]) {
      const original = await (
        await seed.request.get(
          `${productionOrigin}/api/v1/folders/${sourceAccount.folders[key]}`,
          { headers: sourceHeaders },
        )
      ).json();
      const created = await seed.request.post(
        `${productionOrigin}/api/v1/folders`,
        {
          headers,
          data: {
            title: original.title,
            description: original.description,
            template_key: original.template_key,
          },
        },
      );
      if (!created.ok()) throw Error("QA fixture folder " + created.status());
      const folder = await created.json();
      account.folders[key] = folder.id;
      const materials = await (
        await seed.request.get(
          `${productionOrigin}/api/v1/library/folders/${sourceAccount.folders[key]}/materials?limit=100`,
          { headers: sourceHeaders },
        )
      ).json();
      for (const material of materials.items.toReversed()) {
        const response = await seed.request.post(
          `${productionOrigin}/api/v1/folders/${folder.id}/materials`,
          {
            headers,
            data: {
              values: material.values,
              metadata: material.metadata,
              difficulty: material.difficulty,
            },
          },
        );
        if (!response.ok())
          throw Error("QA fixture material " + response.status());
      }
    }
    await fs.writeFile(fixtureFile, JSON.stringify(account));
  } finally {
    await seed.close();
  }
}
const errors = [],
  measurements = [];
const setupMode = phase.includes("setup");
const questionSet = phase.includes("questions"),
  folderKey = questionSet ? "go" : "en";
try {
  for (const width of orientation
    ? [390, 844]
    : motion
      ? [375, 1440]
      : [320, 375, 420, 768, 1024, 1440])
    for (const app of ["donor", "production"]) {
      const context = await browser.newContext({
        viewport: {
          width,
          height: orientation ? (width > 700 ? 390 : 844) : 1000,
        },
        hasTouch: orientation,
        colorScheme: "dark",
        reducedMotion: motion ? "no-preference" : "reduce",
        ...(motion
          ? { recordVideo: { dir: path.join(out, `${app}-${width}-video`) } }
          : {}),
      });
      await context.addInitScript(
        ({ app, id, motion }) =>
          localStorage.setItem(
            app === "donor"
              ? "atlas-preferences-v2"
              : `knowledge:appearance:v1:${id}`,
            JSON.stringify({
              themePreset: "graphite",
              appearanceMode: "dark",
              fontFamily: "inter",
              motionMode: motion ? "balanced" : "minimal",
              density: "normal",
            }),
          ),
        { app, id: account.userId, motion },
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
        await page.goto(
          `${productionOrigin}/folders/${account.folders[folderKey]}`,
        );
        await page
          .getByRole("button", { name: "Train folder", exact: true })
          .click();
      } else {
        await page.goto("http://127.0.0.1:4174/?scenario=normal#library");
        if (width <= 700)
          await page
            .getByRole("button", { name: "Открыть меню", exact: true })
            .click();
        await page
          .getByRole("button", { name: "Тренировка", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Начать тренировку", exact: true })
          .click();
        const dialog = page.getByRole("dialog");
        await dialog
          .getByRole("checkbox", {
            name: questionSet ? /Go Backend/ : /English B2/,
          })
          .check();
      }
      if (setupMode) {
        const captureSetup = async (state) => {
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          await page.screenshot({
            path: path.join(out, app + "-" + width + "-" + state + ".png"),
            animations: "disabled",
          });
          measurements.push({
            app,
            width,
            state,
            nodes: await page
              .locator("dialog[open]")
              .last()
              .evaluate((n) => {
                const r = n.getBoundingClientRect();
                return [
                  {
                    selector: "dialog",
                    x: r.x,
                    y: r.y,
                    width: r.width,
                    height: r.height,
                    overflow: n.scrollWidth > n.clientWidth,
                  },
                ];
              }),
          });
        };
        await page.locator("dialog[open] .layer-head h2").last().click();
        await captureSetup("setup");
        if ([375, 1440].includes(width)) {
          await page
            .getByRole("dialog")
            .getByRole("button", { name: /Создать пресет/ })
            .click();
          await captureSetup("preset");
        }
        await context.close();
        continue;
      }
      await page
        .getByRole("dialog")
        .getByRole("button", {
          name: app === "donor" ? "Начать тренировку" : "Start training",
          exact: true,
        })
        .click();
      if (phase.includes("finish")) {
        await page.locator(".learning-card").waitFor();
        const finish = page.getByRole("button", {
          name: "Завершить",
          exact: true,
        });
        await expect(finish).toBeEnabled();
        await finish.click();
        if (app === "donor")
          await page
            .getByRole("alertdialog")
            .getByRole("button", { name: "Завершить тренировку", exact: true })
            .click();
      }
      if (phase.includes("summary") || phase.includes("finish")) {
        await page.locator(".learning-card, .summary-card").first().waitFor();
        for (
          let n = 0;
          n < 40 && !(await page.locator(".summary-card").count());
          n++
        ) {
          const correct = page.getByRole("button", {
            name: app === "donor" ? "Помню" : "Correct",
            exact: true,
          });
          await expect(correct).toBeEnabled();
          if (app === "production") {
            const updated = page.waitForResponse(
              (r) =>
                r.url().endsWith("/training/combined/current") &&
                r.request().method() === "POST",
            );
            await correct.click();
            await updated;
          } else await correct.click();
        }
        await page.locator(".summary-card").waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await page.screenshot({
          path: path.join(out, `${app}-${width}-summary.png`),
          animations: "disabled",
        });
        measurements.push({
          app,
          width,
          state: "summary",
          nodes: await page.locator(".summary-card").evaluate((n) => {
            const r = n.getBoundingClientRect();
            return [
              {
                selector: ".summary-card",
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                overflow: n.scrollWidth > n.clientWidth,
              },
            ];
          }),
        });
        await context.close();
        continue;
      }
      await page.locator(".learning-card").waitFor();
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
          nodes: await page.evaluate(() =>
            [
              ".page-header",
              ".difficulty",
              ".focus-page",
              ".training-carousel-viewport",
              ".slot-current",
              ".learning-stage",
              ".learning-face[aria-hidden=false]",
              ".training-card-meta",
              ".training-nav",
              ".rating-row",
            ].map((selector) => {
              const n = document.querySelector(selector);
              if (!n) return { selector, missing: true };
              const r = n.getBoundingClientRect();
              return {
                selector,
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                overflow: n.scrollWidth > n.clientWidth,
              };
            }),
          ),
        });
      };
      await capture("question");
      if (motion) {
        const sample = await page.evaluate(
          () =>
            new Promise((resolve) => {
              const rotor = document.querySelector(".learning-rotor"),
                card = document.querySelector(".learning-card"),
                frames = [],
                start = performance.now();
              const read = () => ({
                transform: getComputedStyle(rotor).transform,
                side: card.getAttribute("data-side"),
                animations: rotor.getAnimations().map((a) => ({
                  state: a.playState,
                  duration: a.effect.getTiming().duration,
                  easing: a.effect.getTiming().easing,
                })),
              });
              const before = read();
              document.querySelector(".learning-stage").click();
              const frame = (now) => {
                frames.push({ t: now - start, ...read() });
                if (now - start < 750) requestAnimationFrame(frame);
                else resolve({ before, frames });
              };
              requestAnimationFrame(frame);
            }),
        );
        await fs.writeFile(
          path.join(out, `${app}-${width}-flip-frames.json`),
          JSON.stringify(sample, null, 2),
        );
        if (new Set(sample.frames.map((frame) => frame.transform)).size < 3)
          throw Error(`${app} ${width}: missing intermediate flip frames`);
        await expect(page.locator(".learning-card")).toHaveAttribute(
          "data-side",
          "answer",
        );
        await page.evaluate(async () => {
          for (let i = 0; i < 3; i++) {
            document.querySelector(".learning-stage").click();
            await new Promise((resolve) => setTimeout(resolve, 35));
          }
          await new Promise((resolve) => setTimeout(resolve, 650));
        });
        await expect(page.locator(".learning-card")).toHaveAttribute(
          "data-side",
          "question",
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        const reduced = await page.evaluate(async () => {
          document.querySelector(".learning-stage").click();
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          return {
            side: document
              .querySelector(".learning-card")
              .getAttribute("data-side"),
            animations: document
              .querySelector(".learning-rotor")
              .getAnimations().length,
          };
        });
        if (reduced.side !== "answer" || reduced.animations)
          throw Error(
            `${app} ${width}: reduced motion did not settle directly`,
          );
        await fs.writeFile(
          path.join(out, `${app}-${width}-rapid-reduced.json`),
          JSON.stringify({ rapidFinal: "question", reduced }, null, 2),
        );
      } else await page.locator(".learning-stage").click();
      await capture("answer");
      if ([375, 1440].includes(width)) {
        const details = page.getByRole("button", {
          name: questionSet ? "Полный ответ" : "Примеры",
          exact: true,
        });
        if (await details.count()) {
          await details.click();
          await capture("expanded");
        }
      }
      if (motion) {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.locator(".learning-stage").click();
        if (app === "donor") await page.locator(".training-return").click();
        else
          await page
            .getByRole("link", { name: "Back to library", exact: true })
            .click();
        await expect(page.locator(".learning-rotor")).toHaveCount(0);
        const leaked = await page.evaluate(() =>
          document
            .getAnimations()
            .some((a) =>
              a.effect?.target?.classList?.contains("learning-rotor"),
            ),
        );
        if (leaked)
          throw Error(`${app} ${width}: flip animation leaked after unmount`);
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

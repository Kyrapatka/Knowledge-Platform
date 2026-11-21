import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
const productionOrigin =
  process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const phase = process.argv[2] || "interview-states-1";
const orientation = phase.includes("orientation");
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/focus-setup-states-3-account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" });
const errors = [],
  measurements = [];
try {
  for (const width of orientation
    ? [390, 844]
    : phase.includes("fonts")
      ? [320, 375, 390, 430, 768, 1440, 1920]
      : [320, 375, 420, 768, 1024, 1440])
    for (const app of ["donor", "production"]) {
      const context = await browser.newContext({
        viewport: {
          width,
          height: orientation ? (width > 700 ? 390 : 844) : 1000,
        },
        hasTouch: orientation,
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
      const capture = async (state) => {
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await page.screenshot({
          path: path.join(out, `${app}-${width}-${state}.png`),
          animations: "disabled",
        });
        measurements.push({
          app,
          width,
          state,
          documentOverflow: await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          overflowing: await page.evaluate(() =>
            [...document.querySelectorAll("main *")].flatMap((node) => {
              const rect = node.getBoundingClientRect(),
                style = getComputedStyle(node);
              if (
                rect.width &&
                rect.right > innerWidth + 1 &&
                style.position !== "fixed" &&
                !node.closest(
                  "[inert],[aria-hidden=true],.slot-previous,.slot-next",
                )
              )
                return [
                  {
                    tag: node.tagName,
                    className: node.className,
                    x: rect.x,
                    width: rect.width,
                    right: rect.right,
                    scroll: node.scrollWidth,
                    client: node.clientWidth,
                  },
                ];
              return [];
            }),
          ),
          nodes: await page.evaluate(() =>
            [
              ".page-header",
              ".interview-setup",
              ".config-panel",
              ".interview-plan",
              ".interview-session",
              ".training-carousel-viewport",
              ".learning-stage",
              ".learning-face[aria-hidden=false]",
              ".focus-secondary",
              ".rating-row",
              ".session-stats",
              ".learning-front h2",
              ".learning-back > .answer-content",
              ".training-section-copy .answer-content",
            ].map((selector) => {
              const node = document.querySelector(selector);
              if (!node) return { selector, missing: true };
              const r = node.getBoundingClientRect();
              return {
                selector,
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                fontSize: getComputedStyle(node).fontSize,
                lineHeight: getComputedStyle(node).lineHeight,
                overflow: node.scrollWidth > node.clientWidth,
              };
            }),
          ),
        });
      };
      let headers;
      if (app === "production") {
        await page.goto(`${productionOrigin}/`);
        await page
          .getByLabel("Username", { exact: true })
          .fill(account.nickname);
        await page
          .getByLabel("Password", { exact: true })
          .fill(account.password);
        const login = page.waitForResponse(
          (r) =>
            r.url().endsWith("/auth/browser/login") &&
            r.request().method() === "POST",
        );
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        headers = {
          Authorization: `Bearer ${(await (await login).json()).access_token}`,
        };
        const active = await context.request.get(
          `${productionOrigin}/api/v1/training/mock-interviews/active`,
          { headers },
        );
        if (active.ok()) {
          const previous = await active.json();
          const done = await context.request.post(
            `${productionOrigin}/api/v1/training/sessions/${previous.session.id}/finish`,
            { headers },
          );
          if (!done.ok()) throw Error("QA finish " + done.status());
        }
        await page.evaluate(
          (id) => localStorage.removeItem(`knowledge:interview:${id}`),
          account.userId,
        );
        await page.goto(`${productionOrigin}/interview`);
        await page
          .getByRole("button", { name: "Choose folders manually", exact: true })
          .click();
        const section = page.locator(".selector-mobile-group").first();
        if (await section.isVisible()) await section.click();
        await page.getByRole("checkbox", { name: /Go Backend/ }).check();
        await page
          .getByRole("group", { name: "Режим интервью", exact: true })
          .getByRole("button", { name: "Deep", exact: true })
          .click();
        await page
          .getByRole("group", { name: "Глубина интервью", exact: true })
          .getByRole("button", { name: "2", exact: true })
          .click();
      } else {
        await page.goto("http://127.0.0.1:4174/?scenario=normal#interview");
        await page
          .getByRole("heading", { name: "Настройка интервью", exact: true })
          .waitFor();
        await page
          .getByRole("checkbox", { name: "PostgreSQL", exact: true })
          .uncheck();
      }
      await capture("setup");
      if (app === "production") {
        await page
          .getByText("Дополнительные настройки", { exact: true })
          .click();
        await page
          .getByRole("checkbox", {
            name: "Bank testing mode / Include drafts",
            exact: true,
          })
          .check();
      }
      await page
        .getByRole("button", {
          name: app === "donor" ? "Начать интервью" : "Start Mock",
          exact: true,
        })
        .click();
      await page.locator(".learning-card").waitFor();
      await capture("question");
      await page
        .getByRole("button", {
          name: app === "donor" ? "Посмотреть ответ" : "Reveal Answer",
          exact: true,
        })
        .click();
      await capture("answer");
      if ([375, 1440].includes(width)) {
        await page
          .getByRole("button", { name: "Полный ответ", exact: true })
          .click();
        await capture("expanded");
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

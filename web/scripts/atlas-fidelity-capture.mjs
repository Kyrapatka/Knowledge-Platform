import fs from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { chromium } from "@playwright/test";
const root = path.resolve(import.meta.dirname, "../..");
const donorRoot = "E:/go_pr/knowledge-platform UI-only";
const productionOrigin =
  process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
const phase = process.argv[2] || "before";
const orientation = phase.includes("orientation");
const out = path.join(root, "docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
await fs.mkdir(path.join(root, "tmp/fidelity"), { recursive: true });
const model = (await fs.readFile(path.join(donorRoot, "src/model.ts"), "utf8"))
  .replace(/export\s*\{\s*defaults\s*\}\s*from\s*["']\.\/appearance["'];?/, "")
  .replace(
    /import\s*\{[^}]*defaults[^}]*\}\s*from\s*["']\.\/appearance["'];?/,
    "const defaults = {};",
  );
const code = ts.transpileModule(model, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
  },
}).outputText;
const { fixture } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);
const reference = fixture();
const browser = await chromium.launch({ channel: "msedge" });
const donor = await browser.newContext({
  hasTouch: orientation,
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  colorScheme: "dark",
  reducedMotion: "reduce",
});
const prod = await browser.newContext({
  hasTouch: orientation,
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  colorScheme: "dark",
  reducedMotion: "reduce",
});
const a = await donor.newPage(),
  b = await prod.newPage();
const errors = [];
a.on("pageerror", (e) => errors.push({ app: "donor", error: e.message }));
b.on("pageerror", (e) => errors.push({ app: "production", error: e.message }));
try {
  await b.goto(`${productionOrigin}/`);
  await b.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  let account;
  try {
    account = JSON.parse(
      await fs.readFile(path.join(root, "tmp/fidelity/account.json"), "utf8"),
    );
  } catch {}
  if (!account) {
    const nickname = `fid${Date.now().toString(36)}`;
    const password = "FidelityQA2026!";
    const auth = await b.evaluate(
      async ({ nickname, password }) => {
        const r = await fetch("/api/v1/auth/browser/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nickname, password }),
        });
        if (!r.ok) throw Error("QA registration " + r.status);
        return r.json();
      },
      { nickname, password },
    );
    const headers = { Authorization: `Bearer ${auth.access_token}` };
    const folders = {};
    for (const f of reference.folders.filter((f) => !f.public)) {
      const r = await prod.request.post(`${productionOrigin}/api/v1/folders`, {
        headers,
        data: {
          title: f.title,
          description: f.description,
          template_key: {
            word: "english_words",
            question: "interview_questions",
            formula: "formulas",
          }[f.kind],
        },
      });
      if (r.status() !== 201) throw Error("QA folder create " + r.status());
      const folder = await r.json();
      folders[f.id] = folder.id;
      for (const m of reference.materials.filter((m) => m.folderId === f.id)) {
        const values =
          f.kind === "word"
            ? { foreign: m.q, native: m.a }
            : f.kind === "formula"
              ? { name: m.q, formula: m.a }
              : { question: m.q, short_answer: m.a, answer: m.full || m.a };
        const response = await prod.request.post(
          `${productionOrigin}/api/v1/folders/${folder.id}/materials`,
          {
            headers,
            data: { values, metadata: { topic: m.topic }, difficulty: "easy" },
          },
        );
        if (response.status() !== 201)
          throw Error("QA material create " + response.status());
      }
    }
    account = { nickname, password, userId: auth.user.id, folders };
    await fs.writeFile(
      path.join(root, "tmp/fidelity/account.json"),
      JSON.stringify(account),
    );
  } else {
    await b.getByLabel("Username", { exact: true }).fill(account.nickname);
    await b.getByLabel("Password", { exact: true }).fill(account.password);
    await b.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await b.locator(".atlas-content").waitFor();
  await b.evaluate(
    ({ account, reference }) => {
      const colors = { go: "green", sql: "purple", en: "yellow", math: "blue" };
      localStorage.setItem(
        `knowledge:library-preferences:${account.userId}`,
        JSON.stringify({
          version: 1,
          sort: "created",
          favoritesFirst: false,
          categories: reference.sections.map((s) => ({
            ...s,
            collapsed: false,
          })),
          folders: Object.fromEntries(
            reference.folders
              .filter((f) => !f.public)
              .map((f) => [
                account.folders[f.id],
                {
                  categoryId: f.sectionId,
                  color: colors[f.id],
                  favorite: f.favorite,
                },
              ]),
          ),
          defaultCopyFolderId: null,
          recentCopyTargets: [],
        }),
      );
      localStorage.setItem(
        `knowledge:appearance:v1:${account.userId}`,
        JSON.stringify({
          themePreset: "graphite",
          appearanceMode: "dark",
          fontFamily: "inter",
          motionMode: "minimal",
          density: "normal",
        }),
      );
    },
    { account, reference },
  );
  await a.addInitScript(() =>
    localStorage.setItem(
      "atlas-preferences-v2",
      JSON.stringify({
        themePreset: "graphite",
        appearanceMode: "dark",
        fontFamily: "inter",
        motionMode: "minimal",
        density: "normal",
      }),
    ),
  );
  const measurements = [];
  if (phase.includes("home")) {
    for (const id of Object.values(account.folders).slice(0, 3)) {
      await b.goto(`${productionOrigin}/folders/${id}`);
      await b.locator(".folder-shared-heading").waitFor();
    }
  }
  const screens = phase.includes("folder")
    ? [["folder", "#library/folder/go", `/folders/${account.folders.go}`]]
    : phase.includes("library")
      ? [["library", "#library", "/"]]
      : phase.includes("home")
        ? [["home", "#home", "/home"]]
        : phase.includes("statistics")
          ? [["statistics", "#statistics", "/statistics"]]
          : phase.includes("settings")
            ? [["settings", "#settings", "/settings"]]
            : [
                ["library", "#library", "/"],
                ["home", "#home", "/home"],
                ["settings", "#settings", "/settings"],
                ["interview", "#interview", "/interview"],
                ["statistics", "#statistics", "/statistics"],
              ];
  for (const [screen, hash, route] of screens) {
    for (const width of orientation
      ? [390, 844]
      : [320, 375, 420, 768, 1024, 1440]) {
      for (const [app, page, url] of [
        ["donor", a, `http://127.0.0.1:4174/?scenario=normal${hash}`],
        ["production", b, `${productionOrigin}${route}`],
      ]) {
        await page.setViewportSize({
          width,
          height: orientation ? (width > 700 ? 390 : 844) : 1000,
        });
        await page.goto(url);
        await page
          .locator(app === "donor" ? ".content" : ".atlas-content")
          .waitFor();
        if (screen === "library")
          await page.locator(".folder-card").first().waitFor();
        if (screen === "folder")
          await page
            .locator(app === "donor" ? ".material-v2-row" : ".material-row")
            .first()
            .waitFor();
        if (screen === "library" && app === "production")
          await page.locator('[data-recent-state="ready"]').waitFor();
        if (screen === "home") await page.locator(".home-v1").waitFor();
        if (screen === "settings") {
          await page
            .locator(".appearance-preview .preview-search input")
            .waitFor();
          if (app === "production")
            await page
              .locator(".appearance-preview .material-content")
              .waitFor();
        }
        if (screen === "statistics") {
          await page.locator(".period-card.current").waitFor();
          await page
            .getByRole("group", { name: "Раздел статистики", exact: true })
            .getByRole("button", { name: "Обзор", exact: true })
            .click();
          await page.locator(".metric-grid").waitFor();
        }
        await page.evaluate(async () => document.fonts.ready);
        // A neutral pointer click clears route-heading keyboard focus naturally.
        // Keep actual focus styles intact for the dedicated keyboard captures.
        await page.mouse.click(1, 1);
        await page.mouse.move(0, 0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await page.screenshot({
          path: path.join(out, `${screen}-${app}-${width}.png`),
          fullPage: !(await page
            .locator('dialog[open], [role="dialog"]:visible')
            .count()),
          animations: "disabled",
        });
        if (
          screen === "statistics" &&
          phase.includes("states") &&
          [375, 1440].includes(width)
        ) {
          for (const tab of ["Направления", "История"]) {
            await page
              .getByRole("group", { name: "Раздел статистики", exact: true })
              .getByRole("button", { name: tab, exact: true })
              .click();
            await page.mouse.move(0, 0);
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.evaluate(
              () =>
                new Promise((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
            );
            await page.screenshot({
              path: path.join(
                out,
                `${screen}-${app}-${width}-${tab === "Направления" ? "directions" : "history"}.png`,
              ),
              fullPage: !(await page
                .locator('dialog[open], [role="dialog"]:visible')
                .count()),
              animations: "disabled",
            });
          }
        }
        if (
          screen === "library" &&
          phase.includes("states") &&
          [375, 1440].includes(width)
        ) {
          for (const [state, name] of [
            ["compact", "Компактная сетка"],
            ["dense", "Плотная сетка"],
            ["list", "Список"],
            ["grid", "Сетка"],
          ]) {
            await page.getByRole("button", { name, exact: true }).click();
            await page.screenshot({
              path: path.join(out, `${screen}-${app}-${width}-${state}.png`),
              fullPage: !(await page
                .locator('dialog[open], [role="dialog"]:visible')
                .count()),
              animations: "disabled",
            });
          }
          const check = page.locator(".folder-select-target input").first();
          await check.check();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-selected.png`),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          await check.uncheck();
          await page.locator(".folder-menu-trigger").first().click();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-menu.png`),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          await page.keyboard.press("Escape");
        }
        if (
          screen === "folder" &&
          phase.includes("states") &&
          [375, 1440].includes(width)
        ) {
          for (const [state, name] of [
            ["table", "Подробная таблица"],
            ["list", "Компактный список"],
          ]) {
            await page.getByRole("button", { name, exact: true }).click();
            await page.screenshot({
              path: path.join(out, `${screen}-${app}-${width}-${state}.png`),
              fullPage: !(await page
                .locator('dialog[open], [role="dialog"]:visible')
                .count()),
              animations: "disabled",
            });
          }
          await page
            .getByRole("button", { name: "Выделение", exact: true })
            .click();
          const check = page.locator(".material-row-checkbox").first();
          await check.check();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-selected.png`),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          await page
            .getByRole("button", { name: "Выделение", exact: true })
            .click();
          await page.locator(".material-row-open").first().click();
          await page.locator('[data-testid="material-preview"]').waitFor();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-preview.png`),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          if (width <= 980) await page.keyboard.press("Escape");
          else
            await page
              .getByRole("button", {
                name:
                  app === "donor"
                    ? "Закрыть предпросмотр"
                    : "Close material preview",
                exact: true,
              })
              .click();
          await page
            .getByRole("button", { name: /^Действия материала:/ })
            .first()
            .click();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-menu.png`),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          await page.keyboard.press("Escape");
          await page.evaluate(() => window.scrollTo(0, 0));
        }
        if (screen === "folder" && phase.includes("editor")) {
          await page
            .getByRole("button", { name: /^Действия материала:/ })
            .first()
            .click();
          await page
            .getByRole("button", {
              name: "Редактировать материал",
              exact: true,
            })
            .click();
          const editor = page.getByRole("dialog");
          await editor.waitFor();
          if (app === "production")
            await editor
              .getByRole("button", { name: "Save material", exact: true })
              .waitFor();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-editor.png`),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          if ([375, 1440].includes(width)) {
            await editor
              .getByRole("button", { name: "Предпросмотр", exact: true })
              .click();
            await page.screenshot({
              path: path.join(
                out,
                `${screen}-${app}-${width}-editor-preview.png`,
              ),
              fullPage: !(await page
                .locator('dialog[open], [role="dialog"]:visible')
                .count()),
              animations: "disabled",
            });
          }
          await page.keyboard.press("Escape");
        }
        if (screen === "folder" && phase.includes("parameters")) {
          await page.getByLabel("Настройки папки", { exact: true }).click();
          if (app === "production")
            await page
              .getByRole("button", { name: "Edit folder", exact: true })
              .click();
          await page
            .locator('[data-testid="folder-appearance-controls"]')
            .waitFor();
          await page.screenshot({
            path: path.join(out, `${screen}-${app}-${width}-parameters.png`),
            fullPage: false,
            animations: "disabled",
          });
          await page.keyboard.press("Escape");
        }
        const geometry = await page.evaluate(() =>
          Object.fromEntries(
            [
              "h1",
              ".folder-grid",
              ".folder-card",
              ".fidelity-folder-surface",
              ".folder-card-copy strong",
              ".folder-controls",
              ".folder-symbol",
              ".folder-icon",
              ".library-tabs",
              ".topbar",
              ".atlas-topbar",
              ".content",
              ".atlas-content",
              ".btn",
              ".search-field",
              ".folder-bookmark",
              ".recent h2",
              ".fidelity-recent h2",
              ".hp-heading",
              ".hp-hero",
              ".hp-statistics",
              ".hp-actions",
              ".hp-activity",
              ".hp-favourites",
              ".hp-sections",
              ".hp-review",
              ".settings-layout",
              ".settings-nav",
              ".settings-nav button.active",
              ".settings-content",
              ".appearance-grid",
              ".appearance-preview",
              ".saturation-control input",
            ].map((s) => {
              const n = document.querySelector(s);
              if (!n) return [s, null];
              const r = n.getBoundingClientRect(),
                c = getComputedStyle(n);
              return [
                s,
                {
                  x: r.x,
                  y: r.y,
                  width: r.width,
                  height: r.height,
                  font: c.font,
                  fontSize: c.fontSize,
                  padding: c.padding,
                  gap: c.gap,
                  background: c.backgroundColor,
                },
              ];
            }),
          ),
        );
        measurements.push({
          screen,
          app,
          width,
          geometry,
          overflow: await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
        });
        if (
          screen === "settings" &&
          phase.includes("states") &&
          [375, 1440].includes(width)
        ) {
          await page.locator(".controls-folder-defaults > summary").click();
          await page
            .locator('[data-testid="folder-appearance-controls"]')
            .waitFor();
          await page.screenshot({
            path: path.join(
              out,
              `${screen}-${app}-${width}-future-folders.png`,
            ),
            fullPage: !(await page
              .locator('dialog[open], [role="dialog"]:visible')
              .count()),
            animations: "disabled",
          });
          for (const [tab, suffix] of [
            ["Общие", "general"],
            ["Обучение", "learning"],
            ["Горячие клавиши", "hotkeys"],
            ["Данные", "data"],
            ["Внешний вид", "appearance"],
          ]) {
            await page
              .getByRole("navigation", {
                name: "Разделы настроек",
                exact: true,
              })
              .getByRole("button", { name: tab, exact: true })
              .click();
            await page.mouse.move(0, 0);
            await page.evaluate(() => window.scrollTo(0, 0));
            if (suffix !== "appearance")
              await page.screenshot({
                path: path.join(out, `${screen}-${app}-${width}-${suffix}.png`),
                fullPage: !(await page
                  .locator('dialog[open], [role="dialog"]:visible')
                  .count()),
                animations: "disabled",
              });
          }
        }
      }
    }
  }
  await fs.writeFile(
    path.join(out, "measurements.json"),
    JSON.stringify({ phase, errors, measurements }, null, 2),
  );
  console.log(
    JSON.stringify({
      phase,
      screens: screens.length,
      screenshots: (await fs.readdir(out)).filter((file) =>
        file.endsWith(".png"),
      ).length,
      errors,
    }),
  );
} finally {
  await browser.close();
}

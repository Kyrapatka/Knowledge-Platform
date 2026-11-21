import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "native-zoom-final-1";
const windowWidth = phase.includes("phone") ? 750 : 1440;
const forcedColors = phase.includes("forced-colors");
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const extension = path.resolve("tmp/fidelity", `zoom-extension-${phase}`);
await fs.mkdir(extension, { recursive: true });
await fs.writeFile(
  path.join(extension, "manifest.json"),
  JSON.stringify({
    manifest_version: 3,
    name: "Isolated Atlas QA zoom",
    version: "1.0",
    permissions: ["tabs"],
    background: { service_worker: "background.js" },
  }),
);
await fs.writeFile(
  path.join(extension, "background.js"),
  `chrome.tabs.onUpdated.addListener((id, change, tab) => {if(change.status === 'complete' && tab.url?.startsWith('http://127.0.0.1:')) chrome.tabs.setZoom(id,2);});`,
);
const measurements = [],
  errors = [];
let account;
try {
  account = JSON.parse(
    await fs.readFile("tmp/fidelity/native-zoom-account.json", "utf8"),
  );
} catch {}
for (const app of ["donor", "production"]) {
  const context = await chromium.launchPersistentContext(
    path.resolve("tmp/fidelity", phase + "-" + app + "-profile"),
    {
      channel: "msedge",
      headless: true,
      viewport: null,
      colorScheme: "dark",
      reducedMotion: "reduce",
      forcedColors: forcedColors ? "active" : "none",
      recordVideo: { dir: path.join(out, app) },
      args: [
        `--window-size=${windowWidth},1000`,
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    },
  );
  try {
    const origin =
      app === "donor" ? "http://127.0.0.1:4174" : "http://127.0.0.1:8089";
    if (app === "production" && !account) {
      const nickname = `zm${Date.now().toString(36)}`,
        password = "ZoomQA2026!";
      const r = await context.request.post(
        origin + "/api/v1/auth/browser/register",
        { headers: { Origin: origin }, data: { nickname, password } },
      );
      expect(r.status()).toBe(201);
      const auth = await r.json(),
        headers = { Authorization: `Bearer ${auth.access_token}` };
      const f = await context.request.post(origin + "/api/v1/folders", {
        headers,
        data: { title: "English B2", template_key: "english_words" },
      });
      expect(f.status()).toBe(201);
      const folder = await f.json();
      const m = await context.request.post(
        `${origin}/api/v1/folders/${folder.id}/materials`,
        {
          headers,
          data: {
            values: {
              foreign: "resilient",
              native: "устойчивый",
              example: "Stay resilient while learning.",
            },
            metadata: { topic: "Work" },
            difficulty: "medium",
          },
        },
      );
      expect(m.status()).toBe(201);
      account = {
        nickname,
        password,
        userId: auth.user.id,
        folderId: folder.id,
      };
      await fs.writeFile(
        "tmp/fidelity/native-zoom-account.json",
        JSON.stringify(account),
      );
    }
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
      { app, id: account?.userId },
    );
    const page = context.pages()[0];
    page.on("pageerror", (e) => errors.push({ app, message: e.message }));
    if (app === "production") {
      await page.goto(origin + "/");
      const sign = page.getByRole("button", { name: "Sign in", exact: true });
      await page.locator(".atlas-content").or(sign).first().waitFor();
      if (await sign.isVisible()) {
        await page
          .getByLabel("Username", { exact: true })
          .fill(account.nickname);
        await page
          .getByLabel("Password", { exact: true })
          .fill(account.password);
        await sign.click();
      }
      await page.locator(".atlas-content").waitFor();
    }
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker"));
    const capture = async (state) => {
      // Apply zoom through the native extension API even when its initial
      // navigation event happened before the service worker registered.
      await worker.evaluate(async (url) => {
        const tabs = await chrome.tabs.query({});
        const tab = tabs.find((candidate) => candidate.url === url);
        await chrome.tabs.setZoom(tab.id, 2);
      }, page.url());
      await page.waitForFunction(() => devicePixelRatio === 2);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      const zoom = await worker.evaluate(async (url) => {
        const tabs = await chrome.tabs.query({});
        const t = tabs.find((t) => t.url === url);
        return chrome.tabs.getZoom(t.id);
      }, page.url());
      expect(zoom).toBe(2);
      const metrics = await page.evaluate(() => ({
        innerWidth,
        innerHeight,
        outerWidth,
        outerHeight,
        dpr: devicePixelRatio,
        visualScale: visualViewport.scale,
        scrollWidth: document.documentElement.scrollWidth,
        forcedColors: matchMedia("(forced-colors: active)").matches,
      }));
      expect(metrics.outerWidth).toBe(windowWidth);
      expect(metrics.forcedColors).toBe(forcedColors);
      expect(metrics.innerWidth).toBeLessThan(730);
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
      measurements.push({ app, state, nativeZoom: zoom, ...metrics });
      // Native browser zoom changes CSS pixels relative to the physical viewport.
      // Capture the browser surface directly so Playwright does not clip it using CSS dimensions.
      const cdp = await context.newCDPSession(page);
      const picture = await cdp.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: false,
      });
      await fs.writeFile(
        path.join(out, `${app}-${state}.png`),
        Buffer.from(picture.data, "base64"),
      );
      await cdp.detach();
    };
    for (const [state, donor, prod, ready] of [
      ["library", "#library", "/", ".folder-grid"],
      ["home", "#home", "/home", ".home-v1"],
      ["settings", "#settings", "/settings", ".appearance-preview"],
      ["statistics", "#statistics", "/statistics", ".metric-grid"],
      ["interview", "#interview", "/interview", ".page-header"],
    ]) {
      await page.goto(
        app === "donor" ? origin + "/?scenario=normal" + donor : origin + prod,
      );
      await page.locator(ready).first().waitFor();
      await capture(state);
      if (state === "library") {
        await page
          .getByRole("button", {
            name: app === "donor" ? "Создать папку" : "Create folder",
            exact: true,
          })
          .click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await capture("folder-editor");
        await page
          .getByRole("dialog")
          .getByRole("button", {
            name: app === "donor" ? "Закрыть окно" : "Close dialog",
            exact: true,
          })
          .click();
      }
    }
    if (app === "production") {
      await page.goto(origin + "/folders/" + account.folderId);
      await page.locator(".material-row").waitFor();
      await capture("folder");
      await page
        .getByRole("button", { name: "Add material", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await capture("material-editor");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Close dialog", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Train folder", exact: true })
        .click();
    } else {
      await page.goto(origin + "/?scenario=normal#library/folder/en");
      await page.locator(".material-v2-row").first().waitFor();
      await capture("folder");
      await page
        .getByRole("button", { name: "Создать материал", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await capture("material-editor");
      await page.keyboard.press("Escape");
      await page.goto(origin + "/?scenario=normal#library");
      if (await page.evaluate(() => innerWidth <= 700))
        await page
          .getByRole("button", { name: "Открыть меню", exact: true })
          .click();
      await page
        .getByRole("button", { name: "Тренировка", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Начать тренировку", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("checkbox", { name: /English B2/ })
        .check();
    }
    await capture("focus-setup");
    await page
      .getByRole("dialog")
      .getByRole("button", {
        name: app === "donor" ? "Начать тренировку" : "Start training",
        exact: true,
      })
      .click();
    await page.locator(".learning-card").waitFor();
    await capture("focus-question");
    if (app === "production")
      await page
        .getByRole("button", { name: "Flip to answer", exact: true })
        .click();
    else await page.locator(".learning-stage").click();
    await capture("focus-answer");
  } finally {
    await context.close();
  }
}
await fs.writeFile(
  path.join(out, "measurements.json"),
  JSON.stringify(
    {
      method:
        "Native chrome.tabs.setZoom(2) in isolated headless Edge; confirmed by chrome.tabs.getZoom, unchanged physical window, CSS viewport and DPR.",
      measurements,
      errors,
    },
    null,
    2,
  ),
);
expect(errors).toEqual([]);
console.log(JSON.stringify({ phase, shots: measurements.length, errors }));

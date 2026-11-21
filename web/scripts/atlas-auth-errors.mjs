import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "auth-errors-final-1";
const origin = "http://127.0.0.1:8089";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const nickname = `ae${Date.now().toString(36)}`,
  password = "AuthErrorsQA2026!";
const results = [],
  errors = [];
let completed = false;
try {
  const registered = await context.request.post(
    `${origin}/api/v1/auth/browser/register`,
    { headers: { Origin: origin }, data: { nickname, password } },
  );
  expect(registered.status()).toBe(201);
  const auth = await registered.json(),
    headers = { Authorization: `Bearer ${auth.access_token}` };
  await fs.writeFile(
    `tmp/fidelity/${phase}-account.json`,
    JSON.stringify({ nickname, password }),
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await expect(page.locator(".library-tabs")).toBeVisible();
  let mode = "parallel",
    status = 0,
    refreshes = 0,
    initial401 = 0;
  const seen = new Set();
  let release401;
  const both401 = new Promise((r) => {
    release401 = r;
  });
  await context.route("**/api/v1/statistics?*", async (route) => {
    const key = new URL(route.request().url()).searchParams.get("days");
    if (mode === "parallel" && !seen.has(key)) {
      seen.add(key);
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ error: "unauthorized" }),
      });
      initial401++;
      if (initial401 === 2) release401();
    } else if (mode === "expired" || mode === "status") {
      await route.fulfill({
        status: mode === "expired" ? 401 : status,
        contentType: "application/json",
        body: JSON.stringify({
          error: "qa_response",
          message: `QA HTTP ${status}`,
        }),
      });
    } else await route.continue();
  });
  await context.route("**/api/v1/auth/browser/refresh", async (route) => {
    refreshes++;
    if (mode === "parallel") await both401;
    await route.continue();
  });
  async function statsReady() {
    await expect(
      page.locator('[data-stat-metric="answers"] strong'),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  // Two actual independent statistics reads receive401 together. The refresh
  // response remains real; the gate keeps both attempts in the same interval.
  await page.getByRole("link", { name: "Statistics", exact: true }).click();
  await statsReady();
  expect(initial401).toBe(2);
  expect(refreshes).toBe(1);
  results.push({
    scenario: "parallel401 coalesces to one real refresh",
    refreshes,
    passed: true,
  });
  for (const code of [403, 404, 409, 422, 429, 500]) {
    mode = "status";
    status = code;
    await page.goto(`${origin}/statistics`);
    await expect(page.getByRole("alert")).toHaveCount(2);
    await expect(page.getByRole("alert").first()).toContainText(
      `QA HTTP ${code}`,
    );
    await page.screenshot({ path: path.join(out, `statistics-${code}.png`) });
    mode = "normal";
    await page.getByRole("alert").first().getByRole("button").click();
    await statsReady();
    results.push({
      scenario: `HTTP${code} read error and real retry`,
      passed: true,
    });
  }
  const f = await context.request.post(`${origin}/api/v1/folders`, {
    headers,
    data: { title: "Stale search QA", template_key: "english_words" },
  });
  expect(f.status()).toBe(201);
  const folder = await f.json();
  for (const word of ["alpha", "beta"]) {
    const m = await context.request.post(
      `${origin}/api/v1/folders/${folder.id}/materials`,
      {
        headers,
        data: {
          values: { foreign: word, native: word },
          metadata: {},
          difficulty: "easy",
        },
      },
    );
    expect(m.status()).toBe(201);
  }
  await page.goto(`${origin}/folders/${folder.id}`);
  await expect(page.locator(".material-row-open")).toHaveCount(2);
  let releaseOld, oldArrived;
  const oldHeld = new Promise((r) => {
    oldArrived = r;
  });
  const oldGate = new Promise((r) => {
    releaseOld = r;
  });
  await page.route(
    `**/api/v1/library/folders/${folder.id}/materials?*`,
    async (route) => {
      if (new URL(route.request().url()).searchParams.get("q") !== "alpha")
        return route.continue();
      const actual = await route.fetch();
      oldArrived();
      await oldGate;
      try {
        await route.fulfill({ response: actual });
      } catch (e) {
        if (
          !/Target.*closed|already handled|cancelled|aborted/i.test(String(e))
        )
          throw e;
      }
    },
  );
  await page
    .getByRole("searchbox", { name: "Search materials", exact: true })
    .fill("alpha");
  await oldHeld;
  await page
    .getByRole("searchbox", { name: "Search materials", exact: true })
    .fill("beta");
  await expect(page.locator(".material-row-open")).toHaveCount(1);
  await expect(page.locator(".material-row-open")).toContainText("beta");
  releaseOld();
  await page.unrouteAll({ behavior: "wait" });
  await expect(page.locator(".material-row-open")).toHaveCount(1);
  await expect(page.locator(".material-row-open")).toContainText("beta");
  await expect(page.getByRole("alert")).toHaveCount(0);
  results.push({
    scenario: "aborted earlier real search cannot replace newer real result",
    passed: true,
  });

  const second = await context.newPage();
  second.on("pageerror", (e) => errors.push(e.message));
  await second.goto(origin);
  await expect(second.locator(".library-tabs")).toBeVisible();
  // Revoke the owned account's refresh sessions through the real API. Simulate
  // expired access on reads, then observe the real server rejecting refresh.
  const revoked = await context.request.post(
    `${origin}/api/v1/auth/logout-all`,
    { headers },
  );
  expect(revoked.ok()).toBe(true);
  mode = "expired";
  const before = refreshes;
  await page.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(refreshes - before).toBe(1);
  await second.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(
    second.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(refreshes - before).toBe(2);
  results.push({
    scenario: "real revoked refresh, two tabs leave auth without retry loop",
    refreshes: refreshes - before,
    passed: true,
  });
  mode = "normal";
  await page.getByLabel("Username", { exact: true }).fill(nickname);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await statsReady();
  await second.reload();
  await expect(second.locator(".atlas-shell")).toBeVisible();
  await page.getByRole("button", { name: "Open profile", exact: true }).click();
  await context.setOffline(true);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign out", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Could not reach the server" }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();
  await context.setOffline(false);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign out", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    second.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  results.push({
    scenario: "offline logout reports error; real retry logs out both tabs",
    passed: true,
  });
  expect(errors).toEqual([]);
  completed = true;
} finally {
  await context.setOffline(false);
  await context.close();
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, completed, results, errors }, null, 2),
  );
}
console.log(
  JSON.stringify({ phase, completed, states: results.length, errors }),
);

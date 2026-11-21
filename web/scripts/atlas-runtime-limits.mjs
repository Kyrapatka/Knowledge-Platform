import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const phase = process.argv[2] || "runtime-limits-final-1";
const origin = process.env.ATLAS_PRODUCTION_URL || "http://127.0.0.1:8089";
if (new URL(origin).hostname !== "127.0.0.1")
  throw Error("Owned local QA server required");
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
const errors = [],
  results = [];
let completed = false;
const context = await browser.newContext({
  viewport: { width: 375, height: 1000 },
  reducedMotion: "reduce",
});
let nickname = `limit${Date.now().toString(36)}`,
  password = "AtlasLimits2026!";
let reuse = false;
if (process.env.ATLAS_LIMITS_ACCOUNT) {
  ({ nickname, password } = JSON.parse(
    await fs.readFile(process.env.ATLAS_LIMITS_ACCOUNT, "utf8"),
  ));
  reuse = true;
}
try {
  const authResponse = await context.request.post(
    `${origin}/api/v1/auth/browser/${reuse ? "login" : "register"}`,
    {
      headers: { Origin: origin },
      data: { nickname, password },
    },
  );
  expect(authResponse.status()).toBe(reuse ? 200 : 201);
  const auth = await authResponse.json(),
    headers = { Authorization: `Bearer ${auth.access_token}` };
  await fs.writeFile(
    `tmp/fidelity/${phase}-account.json`,
    JSON.stringify({ nickname, password, userId: auth.user.id }),
  );
  const request = async (method, endpoint, data, expected = 200) => {
    const r = await context.request[method](`${origin}/api/v1${endpoint}`, {
      headers,
      ...(data ? { data } : {}),
    });
    expect(r.status(), `${method} ${endpoint}`).toBe(expected);
    return r.json();
  };
  const sources = reuse
    ? (await request("get", "/library")).folders
        .filter((f) => /^Limit source /.test(f.title))
        .map((f) => ({ folder_id: f.id }))
    : [];
  for (let i = sources.length + 1; i <= 100; i++) {
    const f = await request(
      "post",
      "/folders",
      {
        title: `Limit source ${String(i).padStart(3, "0")}`,
        template_key: "english_words",
      },
      201,
    );
    await request(
      "post",
      `/folders/${f.id}/materials`,
      {
        values: { foreign: `word${i}`, native: `Слово ${i}` },
        metadata: {},
        difficulty: "easy",
      },
      201,
    );
    sources.push({ folder_id: f.id });
  }
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/folders/${sources[0].folder_id}`);
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Select all", exact: true }).click();
  await expect(
    dialog.getByRole("checkbox", { name: /^Train with Limit source/ }),
  ).toHaveCount(100);
  for (const box of await dialog
    .getByRole("checkbox", { name: /^Train with Limit source/ })
    .all())
    await expect(box).toBeChecked();
  await page.screenshot({ path: path.join(out, "sources-100-375.png") });
  const started = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/training/combined" &&
      r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const startResponse = await started;
  expect(startResponse.status()).toBe(200);
  const view = await startResponse.json();
  const actual = new Set(
    view.sessions.flatMap((s) => s.plan.source_folder_ids),
  );
  expect([...actual].sort()).toEqual(sources.map((s) => s.folder_id).sort());
  expect(view.current).toBeTruthy();
  await expect(page.locator(".focus-page")).toBeVisible();
  await page.reload();
  await expect(page.locator(".focus-page")).toBeVisible();
  const sessionIDs = view.sessions.map((s) => s.session.id);
  const restored = await request("post", "/training/combined/current", {
    session_ids: sessionIDs,
  });
  expect(
    new Set(restored.sessions.flatMap((s) => s.plan.source_folder_ids)).size,
  ).toBe(100);
  for (const invalid of [
    [sources[0], sources[0]],
    [...sources, sources[0]],
  ]) {
    const response = await context.request.post(
      `${origin}/api/v1/training/combined`,
      { headers, data: { sources: invalid } },
    );
    expect(response.status()).toBe(400);
  }
  const after = await request("post", "/training/combined/current", {
    session_ids: sessionIDs,
  });
  expect(after.summary).toEqual(restored.summary);
  results.push({
    scenario: "100 real sources, UI start, reload, duplicate/101 rejected",
    sources: actual.size,
    sessions: sessionIDs.length,
    passed: true,
  });

  const interview = await request(
    "post",
    "/folders",
    { title: "Preset limit source", template_key: "interview_questions" },
    201,
  );
  for (let i = 1; i <= 201; i++)
    await request(
      "post",
      "/training/mock-presets",
      {
        name: `Limit preset ${String(i).padStart(3, "0")}`,
        folder_ids: [interview.id],
        settings: null,
      },
      201,
    );
  const presets = await request("get", "/training/mock-presets");
  expect(presets).toHaveLength(201);
  await page.goto(`${origin}/interview`);
  await page.locator(".presets > summary").click();
  await expect(page.locator(".preset-row")).toHaveCount(201);
  await page
    .getByRole("combobox", { name: "Sort presets", exact: true })
    .click();
  await page.getByRole("option", { name: "По названию", exact: true }).click();
  const last = page
    .locator(".preset-row")
    .filter({ has: page.getByText("Limit preset 201", { exact: true }) });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    ),
  ).toBe(false);
  await page.screenshot({ path: path.join(out, "presets-201-375.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await last.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(out, "presets-201-1440.png") });
  await page.reload();
  await page.locator(".presets > summary").click();
  await expect(page.locator(".preset-row")).toHaveCount(201);
  const other = await browser.newContext();
  try {
    const login = await other.request.post(
      `${origin}/api/v1/auth/browser/login`,
      { headers: { Origin: origin }, data: { nickname, password } },
    );
    expect(login.status()).toBe(200);
    const otherPage = await other.newPage();
    await otherPage.goto(`${origin}/interview`);
    await otherPage.locator(".presets > summary").click();
    await expect(otherPage.locator(".preset-row")).toHaveCount(201);
  } finally {
    await other.close();
  }
  results.push({
    scenario:
      "201 real server presets, no invented local 200 cap, two browser contexts and reload",
    presets: presets.length,
    passed: true,
  });
  expect(errors).toEqual([]);
  completed = true;
} finally {
  await context.close();
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, completed, results, errors }, null, 2),
  );
}
console.log(JSON.stringify({ phase, completed, results, errors }));

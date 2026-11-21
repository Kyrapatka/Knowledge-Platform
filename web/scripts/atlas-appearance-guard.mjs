import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "appearance-guard-final-1",
  origin = "http://127.0.0.1:8089";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" }),
  errors = [],
  writes = [];
let completed = false,
  normalized;
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  try {
    const login = await context.request.post(
      `${origin}/api/v1/auth/browser/login`,
      {
        headers: { Origin: origin },
        data: { nickname: account.nickname, password: account.password },
      },
    );
    expect(login.status()).toBe(200);
    const auth = await login.json(),
      headers = { Authorization: `Bearer ${auth.access_token}` },
      folderId = account.folders.go;
    const list = await context.request.get(
      `${origin}/api/v1/library/folders/${folderId}/materials`,
      { headers },
    );
    const initial = (await list.json()).items[0];
    const materialURL = `${origin}/api/v1/folders/${folderId}/materials/${initial.id}`;
    const before = await (
      await context.request.get(materialURL, { headers })
    ).json();
    await context.addInitScript(
      ({ id, folderId }) => {
        const invalid = {
          customColor: "#zzzzzz",
          iconColor: "url(https://example.com/invalid-color)",
          color: "unknown",
          icon: "unknown",
          style: "unknown",
          shape: "unknown",
          border: "unknown",
          monogram: "слишком-длинно",
          intensity: 99999,
          brightness: -99999,
        };
        localStorage.setItem(
          `knowledge:appearance:v1:${id}`,
          JSON.stringify({
            themePreset: "unknown",
            appearanceMode: "dark",
            fontFamily: "unknown",
            motionMode: "minimal",
            folderDefaults: invalid,
          }),
        );
        localStorage.setItem(
          `knowledge:library-preferences:${id}`,
          JSON.stringify({
            version: 1,
            categories: [{ id: "__proto__", name: "Invalid section" }],
            folders: { [folderId]: { atlasAppearance: invalid } },
            sort: "unknown",
          }),
        );
      },
      { id: account.userId, folderId },
    );
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (request) => {
      if (
        new URL(request.url()).pathname.startsWith("/api/v1/folders") &&
        request.method() !== "GET"
      )
        writes.push(request.method());
    });
    await page.goto(origin);
    await expect(
      page.getByRole("heading", { name: "My library.", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Go Backend", exact: true }),
    ).toBeVisible();
    normalized = await page.evaluate(
      ({ id, folderId }) => ({
        appearance: JSON.parse(
          localStorage.getItem(`knowledge:appearance:v1:${id}`),
        ),
        folder: JSON.parse(
          localStorage.getItem(`knowledge:library-preferences:${id}`),
        ).folders[folderId].atlasAppearance,
      }),
      { id: account.userId, folderId },
    );
    // The appearance provider normalizes on read without overwriting storage.
    // First render its future-folder UI, then persist through an actual UI edit.
    await page
      .getByRole("button", { name: "Create folder", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.screenshot({
      path: path.join(out, "normalized-future-folder.png"),
    });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto(`${origin}/settings`);
    await page.getByRole("button", { name: "Графит", exact: true }).click();
    normalized.appearance = await page.evaluate(
      (id) => JSON.parse(localStorage.getItem(`knowledge:appearance:v1:${id}`)),
      account.userId,
    );
    for (const value of [
      normalized.folder,
      normalized.appearance.folderDefaults,
    ]) {
      expect(value.customColor).toBeUndefined();
      expect(value.iconColor).toBeUndefined();
      expect(value.icon).toBe("code");
      expect(value.color).toBe("green");
      expect(value.shape).toBe("rounded");
      expect(value.style).toBe("minimal");
      expect(value.intensity).toBe(200);
      expect(value.brightness).toBe(0);
      expect(Array.from(value.monogram).length).toBeLessThanOrEqual(2);
    }
    await page.goto(`${origin}/folders/${folderId}`);
    await expect(page.locator(".material-row-open").first()).toBeVisible();
    const after = await (
      await context.request.get(materialURL, { headers })
    ).json();
    expect(after.values).toEqual(before.values);
    expect(after.metadata).toEqual(before.metadata);
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
    completed = true;
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify(
      {
        phase,
        completed,
        normalized,
        writes,
        errors,
        note: "Invalid stored HEX/enums/bounds were loaded through the actual providers; folder dialog rendered; real material values/metadata remained unchanged. No API writes or fake persisted result.",
      },
      null,
      2,
    ),
  );
}
console.log(
  JSON.stringify({ phase, completed, writes: writes.length, errors }),
);

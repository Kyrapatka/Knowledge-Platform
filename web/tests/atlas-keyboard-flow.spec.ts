import { expect, test, type Locator, type Page } from "@playwright/test";

// Reach the control through the browser's actual tab order, without focus().
async function tabTo(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  for (let index = 0; index < 100; index++) {
    if (await control.evaluate((node) => node === document.activeElement))
      return;
    await page.keyboard.press("Tab");
  }
  throw new Error(
    "The target could not be reached through the native tab order",
  );
}

test("keyboard-only folder, material, import and recall use the real API with named accessibility controls", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const interval = Number(process.env.ATLAS_QA_AUTH_INTERVAL_MS || 0);
  if (interval > 0)
    await new Promise((resolve) => setTimeout(resolve, interval));
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  // Only the disposable account is seeded. Every product action below uses keys.
  const auth = await page.evaluate(async () => {
    const response = await fetch("/api/v1/auth/browser/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: `kb${Date.now().toString(36)}`,
        password: "KeyboardQA2026!",
      }),
    });
    if (!response.ok) throw new Error(`QA registration: ${response.status}`);
    return response.json();
  });
  const headers = { Authorization: `Bearer ${auth.access_token}` };
  await page.reload();
  const create = page.getByRole("button", {
    name: "Create folder",
    exact: true,
  });
  await tabTo(page, create);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("h2")).toBeFocused();
  await tabTo(page, dialog.getByLabel("Folder name"));
  await page.keyboard.type("Keyboard collection");
  await tabTo(
    page,
    dialog.getByRole("button", { name: "Create folder", exact: true }),
  );
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/folders") && r.request().method() === "POST",
  );
  await page.keyboard.press("Enter");
  const folder = await (await created).json();
  await expect(dialog).not.toBeVisible();
  await tabTo(
    page,
    page.getByRole("link", { name: "Keyboard collection", exact: true }),
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Train folder", exact: true }),
  ).toBeDisabled();
  await tabTo(
    page,
    page.getByRole("button", { name: "Add material", exact: true }),
  );
  await page.keyboard.press("Enter");
  await expect(dialog.locator("h2")).toBeFocused();
  await tabTo(page, dialog.getByLabel("Foreign", { exact: true }));
  await page.keyboard.type("evidence");
  await page.keyboard.press("Tab");
  await expect(dialog.getByLabel("Native", { exact: true })).toBeFocused();
  await page.keyboard.type("доказательство");
  await tabTo(
    page,
    dialog.getByRole("button", { name: "Save material", exact: true }),
  );
  await page.keyboard.press("Enter");
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".material-row-open")).toHaveCount(1);
  await tabTo(page, page.getByRole("button", { name: "Import", exact: true }));
  await page.keyboard.press("Enter");
  await expect(dialog.locator("h2")).toBeFocused();
  await tabTo(page, page.getByLabel("Import source", { exact: true }));
  await page.keyboard.type("alpha — альфа\nbeta — бета");
  await tabTo(
    page,
    page.getByRole("button", { name: "Review import", exact: true }),
  );
  await page.keyboard.press("Enter");
  await tabTo(
    page,
    page.getByRole("button", { name: /^Import 2(?: ready)? cards$/ }),
  );
  await page.keyboard.press("Enter");
  await tabTo(
    page,
    page.getByRole("button", { name: "Confirm import", exact: true }),
  );
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Import complete", exact: true }),
  ).toBeVisible();
  await tabTo(
    page,
    dialog.getByRole("button", { name: "Close dialog", exact: true }),
  );
  await page.keyboard.press("Enter");
  await expect(dialog).not.toBeVisible();
  const materials = await page.request.get(
    `/api/v1/library/folders/${folder.id}/materials`,
    { headers },
  );
  expect((await materials.json()).total).toBe(3);
  await tabTo(
    page,
    page.getByRole("button", { name: "Train folder", exact: true }),
  );
  await page.keyboard.press("Enter");
  await tabTo(
    page,
    dialog.getByRole("button", { name: "Start training", exact: true }),
  );
  await page.keyboard.press("Enter");
  let answers = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/training\/sessions\/[^/]+\/actions$/.test(request.url())
    )
      answers++;
  });
  await tabTo(
    page,
    page.getByRole("button", { name: "Flip to answer", exact: true }),
  );
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "Flip to question", exact: true }),
  ).toBeVisible();
  expect(answers).toBe(0);
  await tabTo(page, page.getByRole("button", { name: "Correct", exact: true }));
  const graded = page.waitForResponse((r) =>
    /\/training\/sessions\/[^/]+\/actions$/.test(r.url()),
  );
  await page.keyboard.press("Enter");
  expect((await graded).status()).toBe(200);
  expect(answers).toBe(1);
  const statistics = await page.request.get(
    "/api/v1/statistics?days=7&timezone=Europe%2FMoscow",
    { headers },
  );
  expect((await statistics.json()).totals.answers).toBe(1);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Accessibility.enable");
  const tree = await cdp.send("Accessibility.getFullAXTree");
  const controls = tree.nodes.filter(
    (node) =>
      !node.ignored &&
      ["button", "link", "textbox", "combobox"].includes(
        String(node.role?.value),
      ),
  );
  expect(controls.length).toBeGreaterThan(5);
  expect(
    controls.filter((node) => !String(node.name?.value || "").trim()),
  ).toEqual([]);
  await info.attach("actual-accessibility-control-names", {
    body: JSON.stringify(
      controls.map((node) => ({
        role: node.role?.value,
        name: node.name?.value,
      })),
    ),
    contentType: "application/json",
  });
  expect(errors).toEqual([]);
});

import { test, expect, type Page } from "@playwright/test";
import {
  fixture,
  chooseInputFormat,
  showInputFormat,
} from "./quick-import-fixture";
const key = JSON.stringify(["quick-import-tests", "f1"]);
async function rows(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("knowledge-quick-import", 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    try {
      return await new Promise<any[]>((resolve, reject) => {
        const r = db.transaction("drafts").objectStore("drafts").getAll();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    } finally {
      db.close();
    }
  });
}
async function review(page: Page, text = "apple - яблоко") {
  await page.getByLabel("Import source").fill(text);
  await page
    .getByRole("button", { name: "Review import", exact: true })
    .click();
  await expect(
    page.getByRole("group", { name: "Review filter" }),
  ).toBeVisible();
}
async function reopen(page: Page) {
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Restore draft", exact: true }),
  ).toBeVisible();
}
async function confirm(page: Page) {
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Start a new import?", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete draft and start again", exact: true })
    .click();
  await expect(page.getByLabel("Import source")).toHaveValue("");
}
async function pending(page: Page) {
  await review(page);
  await page
    .getByRole("button", { name: "Import 1 card", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry same import", exact: true }),
  ).toBeEnabled();
}

test("ordinary recovery asks confirmation, cancel preserves data, and deletion survives reload", async ({
  page,
}) => {
  await fixture(page);
  await review(page);
  await page.getByLabel("native", { exact: true }).fill("фрукт");
  await reopen(page);
  const before = (await rows(page)).find((r) => r.key === key);
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Start a new import?", exact: true }),
  ).toContainText("Unsaved edits will be lost");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect((await rows(page)).find((r) => r.key === key)).toEqual(before);
  await page
    .getByRole("button", { name: "Restore draft", exact: true })
    .click();
  await expect(page.getByLabel("native", { exact: true })).toHaveValue("фрукт");
  await reopen(page);
  await confirm(page);
  expect((await rows(page)).find((r) => r.key === key)).toBeUndefined();
  await page.reload();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByLabel("Import source")).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Restore draft", exact: true }),
  ).toHaveCount(0);
});
test("pending recovery can be abandoned with warning, and new import uses a new ID without deleting server cards", async ({
  page,
}) => {
  const f = await fixture(page, "english_words", true);
  const deletions: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE") deletions.push(r.url());
  });
  await pending(page);
  await reopen(page);
  await expect(
    page.getByRole("button", { name: "Start again", exact: true }),
  ).toBeEnabled();
  const before = (await rows(page)).find((r) => r.key === key);
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  const warning = page.getByRole("dialog", {
    name: "Start a new import?",
    exact: true,
  });
  await expect(warning).toContainText(
    "may already have been saved on the server",
  );
  await expect(warning).toContainText("does not cancel");
  await expect(warning).toContainText("duplicates");
  await page.screenshot({
    path: ".cache/start-again-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect((await rows(page)).find((r) => r.key === key)).toEqual(before);
  await confirm(page);
  await review(page, "pear - груша");
  await page
    .getByRole("button", { name: "Import 1 card", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Import complete" }),
  ).toBeVisible();
  expect(f.commands).toHaveLength(2);
  expect(f.commands[1].command_id).not.toBe(f.commands[0].command_id);
  expect(f.materials).toHaveLength(3);
  expect(deletions).toEqual([]);
});
test("delete failure is visible and retry preserves other user and folder drafts", async ({
  page,
}) => {
  await fixture(page);
  await review(page);
  await reopen(page);
  await page.evaluate(async (key) => {
    const db = await new Promise<IDBDatabase>((r) => {
      const q = indexedDB.open("knowledge-quick-import", 1);
      q.onsuccess = () => r(q.result);
    });
    await new Promise<void>((resolve) => {
      const tx = db.transaction("drafts", "readwrite"),
        s = tx.objectStore("drafts"),
        q = s.get(key);
      q.onsuccess = () => {
        for (const k of [
          JSON.stringify(["quick-import-tests", "other"]),
          JSON.stringify(["other", "f1"]),
        ])
          s.put({ ...q.result, key: k });
      };
      tx.oncomplete = () => resolve();
    });
    db.close();
    const original = IDBObjectStore.prototype.delete;
    let fail = true;
    IDBObjectStore.prototype.delete = function (k) {
      if (k === key && fail) {
        fail = false;
        throw new DOMException(
          "Storage temporarily unavailable",
          "UnknownError",
        );
      }
      return original.call(this, k);
    };
  }, key);
  const others = (await rows(page)).filter(
    (r) => r.key !== key && r.key !== "quick-import-revision-clock",
  );
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete draft and start again", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Start a new import?", exact: true })
      .getByRole("alert"),
  ).toContainText("could not be deleted");
  expect((await rows(page)).some((r) => r.key === key)).toBe(true);
  await page
    .getByRole("button", { name: "Delete draft and start again", exact: true })
    .click();
  await expect(page.getByLabel("Import source")).toHaveValue("");
  expect(
    (await rows(page)).filter((r) => r.key !== "quick-import-revision-clock"),
  ).toEqual(others);
});
for (const outcome of ["success", "error"])
  test(`late commit ${outcome} cannot overwrite a new import or clear its busy state`, async ({
    page,
  }) => {
    await fixture(page);
    let release: () => void = () => {};
    let started = false;
    await page.route("**/materials/import", async (route) => {
      const body = route.request().postDataJSON();
      started = true;
      await new Promise<void>((r) => (release = r));
      await route.fulfill(
        outcome === "error"
          ? { status: 422, json: { error: "Rejected" } }
          : {
              json: {
                valid: true,
                created: 1,
                skipped: 0,
                failed: 0,
                issues: [],
                items: body.items.map((i: any) => ({
                  client_id: i.client_id,
                  status: "created",
                })),
              },
            },
      );
    });
    await review(page);
    await page
      .getByRole("button", { name: "Import 1 card", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Confirm import", exact: true })
      .click();
    await expect.poll(() => started).toBe(true);
    await confirm(page);
    await review(page, "pear - груша");
    await page.getByLabel("native", { exact: true }).fill("новый фрукт");
    release();
    await page.waitForTimeout(700);
    await expect(page.getByLabel("native", { exact: true })).toHaveValue(
      "новый фрукт",
    );
    await expect(
      page.getByRole("heading", { name: "Import complete" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Retry same import" }),
    ).toHaveCount(0);
    const current = (await rows(page)).find((r) => r.key === key);
    expect(current.draft.source).toBe("pear - груша");
    expect(current.draft.pending).toBeUndefined();
  });
test("discard during validation ignores old response, clears history/filter/errors, and old autosave stays deleted", async ({
  page,
}) => {
  await fixture(page);
  await review(page, "apple - яблоко\nbook - книга - бук");
  await page.getByLabel("native", { exact: true }).fill("фрукт");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeEnabled();
  let release: () => void = () => {};
  let started = false;
  await page.route("**/materials/import/validate", async (route) => {
    const body = route.request().postDataJSON();
    started = true;
    await new Promise<void>((r) => (release = r));
    await route.fulfill({
      json: {
        valid: false,
        created: 0,
        skipped: 0,
        failed: 1,
        items: [],
        issues: [
          {
            client_id: body.items[0].client_id,
            path: "items[0].values.native",
            code: "invalid",
            severity: "error",
            message: "Old validation error",
          },
        ],
      },
    });
  });
  await page
    .getByRole("button", { name: "Import 1 ready card", exact: true })
    .click();
  await expect.poll(() => started).toBe(true);
  await confirm(page);
  release();
  await page.waitForTimeout(700);
  expect((await rows(page)).find((r) => r.key === key)).toBeUndefined();
  await review(page, "pear - груша");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Redo", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "All 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Issues 0", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Old validation error", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Confirm import")).toHaveCount(0);
  await reopen(page);
  await page
    .getByRole("button", { name: "Restore draft", exact: true })
    .click();
  await expect(page.getByLabel("foreign", { exact: true })).toHaveValue("pear");
});
for (const width of [320, 360, 390, 430])
  test(`pending discard confirmation fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await fixture(page, "english_words", true);
    await pending(page);
    await reopen(page);
    await page
      .getByRole("button", { name: "Start again", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Start a new import?",
      exact: true,
    });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(width);
    expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    const button = dialog.getByRole("button", {
      name: "Delete draft and start again",
      exact: true,
    });
    await expect
      .poll(async () => (await button.boundingBox())!.height)
      .toBeGreaterThanOrEqual(44);
    if (width === 360)
      await page.screenshot({
        path: ".cache/start-again-mobile.png",
        fullPage: true,
      });
    await button.click();
    await expect(page.getByLabel("Import source")).toHaveValue("");
    await showInputFormat(page);
    await expect(
      page.getByRole("button", { name: "Paste text", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  });

test("discard waits for an already started autosave, double click does not duplicate cleanup", async ({
  page,
}) => {
  await fixture(page);
  await review(page);
  await expect
    .poll(async () => !!(await rows(page)).find((r) => r.key === key))
    .toBe(true);
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(
      IDBTransaction.prototype,
      "oncomplete",
    )!;
    let hold = true;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      ...descriptor,
      set(handler) {
        descriptor.set!.call(
          this,
          function (this: IDBTransaction, event: Event) {
            if (this.mode === "readwrite" && hold) {
              hold = false;
              (window as any).releaseOldSave = () => handler.call(this, event);
            } else handler.call(this, event);
          },
        );
      },
    });
  });
  await page.getByLabel("native", { exact: true }).fill("отложенная запись");
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).releaseOldSave))
    .toBe("function");
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  await page
    .getByRole("button", { name: "Delete draft and start again", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Deleting…", exact: true }),
  ).toBeDisabled();
  expect((await rows(page)).some((r) => r.key === key)).toBe(true);
  await page.evaluate(() => (window as any).releaseOldSave());
  await expect(page.getByLabel("Import source")).toHaveValue("");
  await page.waitForTimeout(700);
  expect((await rows(page)).some((r) => r.key === key)).toBe(false);
});

test("new preview stays busy when a discarded request finally settles", async ({
  page,
}) => {
  await fixture(page);
  await review(page);
  let releaseOld: () => void = () => {};
  let releaseNew: () => void = () => {};
  let oldStarted = false,
    newStarted = false;
  await page.route("**/materials/import", async (route) => {
    oldStarted = true;
    await new Promise<void>((r) => (releaseOld = r));
    await route.fulfill({ status: 422, json: { error: "Old failure" } });
  });
  await page
    .getByRole("button", { name: "Import 1 card", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click();
  await expect.poll(() => oldStarted).toBe(true);
  await confirm(page);
  await review(page, "pear - груша");
  await page.route("**/materials/import/validate", async (route) => {
    const body = route.request().postDataJSON();
    newStarted = true;
    await new Promise<void>((r) => (releaseNew = r));
    await route.fulfill({
      json: {
        valid: true,
        created: 1,
        skipped: 0,
        failed: 0,
        issues: [],
        items: body.items.map((i: any) => ({
          client_id: i.client_id,
          status: "create",
        })),
      },
    });
  });
  await page
    .getByRole("button", { name: "Import 1 card", exact: true })
    .click();
  await expect.poll(() => newStarted).toBe(true);
  releaseOld();
  await page.waitForTimeout(200);
  await expect(
    page.getByRole("button", { name: "Checking…", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Retry same import", exact: true }),
  ).toHaveCount(0);
  releaseNew();
  await expect(
    page.getByRole("button", { name: "Confirm import", exact: true }),
  ).toBeEnabled();
});

test("restart serializes with confirmed-operation cleanup already in progress", async ({
  page,
}) => {
  await fixture(page);
  await review(page);
  let release: () => void = () => {};
  let started = false;
  await page.route("**/materials/import", async (route) => {
    const body = route.request().postDataJSON();
    started = true;
    await new Promise<void>((r) => (release = r));
    await route.fulfill({
      json: {
        valid: true,
        created: 1,
        skipped: 0,
        failed: 0,
        issues: [],
        items: body.items.map((i: any) => ({
          client_id: i.client_id,
          status: "created",
        })),
      },
    });
  });
  await page
    .getByRole("button", { name: "Import 1 card", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click();
  await expect.poll(() => started).toBe(true);
  await page.evaluate((key) => {
    const held = new WeakSet<IDBTransaction>();
    const original = IDBObjectStore.prototype.delete;
    let once = true;
    IDBObjectStore.prototype.delete = function (k) {
      if (k === key && once) {
        held.add(this.transaction);
        once = false;
      }
      return original.call(this, k);
    };
    const descriptor = Object.getOwnPropertyDescriptor(
      IDBTransaction.prototype,
      "oncomplete",
    )!;
    Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
      ...descriptor,
      set(handler) {
        descriptor.set!.call(
          this,
          function (this: IDBTransaction, event: Event) {
            if (held.has(this)) {
              (window as any).releaseCleanup = () => handler.call(this, event);
            } else handler.call(this, event);
          },
        );
      },
    });
  }, key);
  await page.getByRole("button", { name: "Start again", exact: true }).click();
  release();
  await expect
    .poll(() => page.evaluate(() => typeof (window as any).releaseCleanup))
    .toBe("function");
  await page
    .getByRole("button", { name: "Delete draft and start again", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Deleting…", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => (window as any).releaseCleanup());
  await expect(page.getByLabel("Import source")).toHaveValue("");
  expect((await rows(page)).find((r) => r.key === key)).toBeUndefined();
});

test("discard resets JSON mode and a prepared preview before new input", async ({
  page,
}) => {
  await fixture(page);
  await chooseInputFormat(page, "Upload JSON");
  await review(
    page,
    JSON.stringify([{ word: "apple", translation: "яблоко" }]),
  );
  await page.getByLabel("native", { exact: true }).fill("фрукт");
  await page
    .getByRole("button", { name: "Import 1 card", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Confirm import", exact: true }),
  ).toBeEnabled();
  await confirm(page);
  await showInputFormat(page);
  await expect(
    page.getByRole("button", { name: "Paste text", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Confirm import")).toHaveCount(0);
  await review(page, "pear - груша");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "All 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

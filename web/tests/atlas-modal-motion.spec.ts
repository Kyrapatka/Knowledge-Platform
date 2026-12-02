import { expect, test, type Page } from "@playwright/test";

async function emptyLibrary(page: Page) {
  const writes: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      "knowledge:appearance:v1:modal-motion",
      JSON.stringify({
        themePreset: "graphite",
        appearanceMode: "dark",
        motionMode: "balanced",
      }),
    );
  });
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/csrf"))
      return route.fulfill({ json: { transport: "bearer" } });
    if (path.endsWith("/auth/browser/refresh"))
      return route.fulfill({
        json: {
          access_token: "ui-motion-fixture",
          user: {
            id: "modal-motion",
            nickname: "Motion fixture",
            status: "active",
          },
        },
      });
    if (path.endsWith("/library"))
      return route.fulfill({
        json: {
          folders: [],
          totals: {
            folder_count: 0,
            material_count: 0,
            due_count: 0,
            learning_count: 0,
            completed_count: 0,
          },
        },
      });
    if (route.request().method() !== "GET") writes.push(path);
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Create folder", exact: true }),
  ).toBeVisible();
  return writes;
}

function closingFrames(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const frames: number[] = [],
          start = performance.now();
        const tick = (now: number) => {
          const dialog = document.querySelector("dialog[open]");
          if (dialog) frames.push(Number(getComputedStyle(dialog).opacity));
          if (now - start < 650) requestAnimationFrame(tick);
          else resolve(frames);
        };
        requestAnimationFrame(tick);
      }),
  );
}

for (const width of [375, 1440]) {
  test(`Atlas layer exits visibly, keeps a declined draft and restores keyboard focus at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const writes = await emptyLibrary(page);
    const create = page.getByRole("button", {
      name: "Create folder",
      exact: true,
    });
    await create.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveCSS("opacity", "1");
    const frames = closingFrames(page);
    await dialog
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    expect(
      (await frames).some((opacity) => opacity > 0 && opacity < 0.99),
    ).toBe(true);
    await expect(create).toBeFocused();

    await create.click();
    await dialog
      .getByLabel("Folder name", { exact: true })
      .fill("Keep this unsaved draft");
    await expect(dialog).toHaveCSS("opacity", "1");
    let discard = false,
      confirmations = 0;
    page.on("dialog", async (prompt) => {
      expect(prompt.type()).toBe("confirm");
      confirmations++;
      if (discard) await prompt.accept();
      else await prompt.dismiss();
    });
    await dialog
      .getByRole("button", { name: "Close dialog", exact: true })
      .dblclick();
    await expect.poll(() => confirmations).toBe(1);
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS("opacity", "1");
    await expect(dialog.getByLabel("Folder name", { exact: true })).toHaveValue(
      "Keep this unsaved draft",
    );
    await expect(
      dialog.getByRole("button", { name: "Create folder", exact: true }),
    ).toBeEnabled();
    await page.screenshot({
      path: info.outputPath("declined-close-keeps-draft.png"),
    });
    discard = true;
    await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(confirmations).toBe(2);
    await expect(create).toBeFocused();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await create.click();
    expect(
      await dialog.evaluate(
        (node) =>
          node
            .getAnimations()
            .filter((animation) => animation.playState === "running").length,
      ),
    ).toBe(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(create).toBeFocused();
    expect(writes).toEqual([]);
  });
}

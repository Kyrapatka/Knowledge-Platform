import { test, expect } from "@playwright/test";

test("mock: independent multi-folder plans, distributions, all depths, replacement, mobile and validation", async ({
  page,
}) => {
  test.setTimeout(240000);
  if (process.env.E2E_DISABLE_RANDOM_UUID === "true") {
    await page.addInitScript(() => {
      Object.defineProperty(globalThis.crypto, "randomUUID", {
        value: undefined,
        configurable: true,
      });
    });
  }
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await page
    .getByLabel("Username", { exact: true })
    .fill(`mock${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("TestKnowledge2026!");
  const auth = page.waitForResponse((r) =>
    r.url().endsWith("/auth/browser/register"),
  );
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  const headers = {
    Authorization: `Bearer ${(await (await auth).json()).access_token}`,
  };
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Mock interview", exact: true }).click();
  await page
    .getByRole("button", { name: "Import question bank", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await expect(modal.locator(".interview-seed-domains label")).toHaveCount(15);
  for (const label of await modal
    .locator(".interview-seed-domains label")
    .all()) {
    const name = (await label.locator("span").innerText()).split("\n")[0];
    await label
      .getByRole("checkbox")
      .setChecked(["Go", "Databases", "Networking"].includes(name));
  }
  const imported = page.waitForResponse(
    (r) =>
      r.url().endsWith("/interview/seed/import") &&
      r.request().method() === "POST",
    { timeout: 90000 },
  );
  await modal.getByRole("button", { name: "Import selected subjects" }).click();
  expect((await imported).ok()).toBeTruthy();
  await expect(modal).not.toBeVisible();
  const library = await (
    await page.request.get("/api/v1/library", { headers })
  ).json();
  expect(library.folders).toHaveLength(3);
  for (const folder of library.folders) {
    const response = await page.request.post("/api/v1/training/plans", {
      headers,
      data: {
        source_folder_ids: [folder.id],
        algorithm_key: "interview_long_term",
        horizon_days: 150,
        pool_size: 5,
      },
    });
    expect(response.status()).toBe(201);
  }
  for (const title of ["English one", "English two"])
    expect(
      (
        await page.request.post("/api/v1/folders", {
          headers,
          data: { title, template_key: "english_words" },
        })
      ).status(),
    ).toBe(201);
  const plansBefore = await (
    await page.request.get("/api/v1/training/plans", { headers })
  ).json();
  await page.reload();
  await page
    .getByRole("button", { name: "Choose folders manually", exact: true })
    .click();
  await page.getByText("Поиск и выбор по секциям", { exact: true }).click();
  const selector = page.getByRole("group", {
    name: "Choose folders",
    exact: true,
  });
  await expect(page.locator(".selector-folder-list input")).toHaveCount(3);
  await page
    .getByRole("checkbox", { name: "Select section Без секции", exact: true })
    .check();
  await expect(
    page
      .locator(".plan-row")
      .filter({ hasText: "Выбрано папок" })
      .locator("strong"),
  ).toHaveText("3");
  await page
    .getByRole("checkbox", { name: "Select section Без секции", exact: true })
    .uncheck();
  await expect(
    page
      .locator(".plan-row")
      .filter({ hasText: "Выбрано папок" })
      .locator("strong"),
  ).toHaveText("0");
  await expect(
    page.getByRole("button", { name: "Start Mock", exact: true }),
  ).toBeDisabled();
  await selector.getByRole("checkbox", { name: /Interview \/ Go/ }).check();
  await selector
    .getByRole("checkbox", { name: /Interview \/ Networking/ })
    .check();
  await page.getByText("Дополнительные настройки", { exact: true }).click();
  await page.getByRole("checkbox", { name: /Bank testing mode/ }).check();
  await page.locator(".fidelity-interview-distribution > summary").click();
  await expect(page.locator(".interview-distribution")).toContainText("78.9%");
  await expect(page.locator(".interview-distribution")).toContainText("21.1%");
  await page
    .getByRole("checkbox", { name: "Select section Без секции", exact: true })
    .check();
  for (const mode of [
    "real",
    "balanced",
    "custom",
    "deep1",
    "deep2",
    "deep3",
  ]) {
    if (mode !== "real") {
      await page
        .getByRole("button", { name: "Choose folders manually", exact: true })
        .click();
      await page.getByText("Поиск и выбор по секциям", { exact: true }).click();
      await page
        .getByRole("checkbox", {
          name: "Select section Без секции",
          exact: true,
        })
        .check();
      await page.getByText("Дополнительные настройки", { exact: true }).click();
      await page.getByRole("checkbox", { name: /Bank testing mode/ }).check();
      await page.locator(".fidelity-interview-distribution > summary").click();
    }
    const modeLabel = mode.startsWith("deep")
      ? "Deep"
      : mode[0].toUpperCase() + mode.slice(1);
    await page
      .getByRole("group", { name: "Режим интервью", exact: true })
      .getByRole("button", { name: modeLabel, exact: true })
      .click();
    if (mode.startsWith("deep"))
      await page
        .getByRole("group", { name: "Глубина интервью", exact: true })
        .getByRole("button", { name: mode.slice(-1), exact: true })
        .click();
    if (mode === "balanced")
      await expect(page.locator(".interview-distribution")).toContainText(
        "33.3%",
      );
    if (mode === "custom") {
      for (const label of ["go", "sql", "http"])
        await page
          .getByRole("spinbutton", { name: `${label} weight`, exact: true })
          .fill("0");
      await expect(
        page.getByText(
          /choose at least one available topic with a positive weight/i,
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Start Mock", exact: true }),
      ).toBeDisabled();
      for (const [label, value] of [
        ["go", "5"],
        ["sql", "3"],
        ["http", "2"],
      ])
        await page
          .getByRole("spinbutton", { name: `${label} weight`, exact: true })
          .fill(value);
      await expect(page.locator(".interview-distribution")).toContainText(
        "50.0%",
      );
      for (const width of [320, 360, 390, 430, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        const overflow = await page.evaluate(() => ({
          width: innerWidth,
          document: document.documentElement.scrollWidth,
          nodes: [...document.querySelectorAll("main *")]
            .flatMap((node) => {
              const r = node.getBoundingClientRect();
              return r.right > innerWidth + 1 && r.width
                ? [
                    {
                      tag: node.tagName,
                      className: node.className,
                      right: r.right,
                      width: r.width,
                    },
                  ]
                : [];
            })
            .slice(0, 12),
        }));
        expect(
          overflow.document <= overflow.width + 1,
          JSON.stringify(overflow),
        ).toBeTruthy();
        await page
          .locator(".fidelity-interview-weights")
          .screenshot({ path: `test-results/mock-custom-${width}.png` });
      }
    }
    const started = page.waitForResponse(
      (r) =>
        r.url().endsWith("/training/mock-interviews") &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Start Mock", exact: true }).click();
    const result = await started;
    expect(result.status()).toBe(200);
    let view = await result.json();
    expect(view.graph.state.practice_only).toBe(true);
    expect(view.current.interview_graph.review_credit).toBe(false);
    expect(view.graph.state.interview_plan.strategy.target_roots).toBe(
      mode === "deep1" ? 4 : mode === "deep2" ? 3 : mode === "deep3" ? 2 : 6,
    );
    await expect(page.locator(".interview-question")).toBeVisible();
    if (mode === "real") {
      await page
        .getByRole("button", { name: "Dismiss bank testing warning" })
        .click();
      await expect(
        page.locator(".fidelity-interview-bank-warning"),
      ).toHaveCount(0);
      const roots = new Set<string>();
      let limitedBody: string | null = null;
      await page.route(
        "**/api/v1/training/sessions/*/actions",
        async (route) => {
          if (limitedBody === null) {
            limitedBody = route.request().postData();
            await route.fulfill({
              status: 429,
              headers: { "Retry-After": "1" },
              json: { error: "rate_limited" },
            });
            return;
          }
          const response = await route.fetch();
          const receipt = await response.json();
          // A saved answer can still be acknowledged after its next card loses
          // access. Leave the live session intact to verify the follow-up read.
          await route.fulfill({
            response,
            json: response.ok()
              ? { ...receipt, session: { ...receipt.session, current: null } }
              : receipt,
          });
        },
        { times: 2 },
      );
      for (let i = 0; i < 20; i++) {
        const response = page.waitForResponse(
          (r) => r.url().endsWith("/actions") && r.status() !== 429,
        );
        const freshSession =
          i === 0
            ? page.waitForResponse(
                (r) =>
                  new URL(r.url()).pathname ===
                    `/api/v1/training/sessions/${view.session.id}` &&
                  r.request().method() === "GET" &&
                  r.ok(),
              )
            : null;
        await page
          .getByRole("button", { name: "Next Root", exact: true })
          .click();
        const received = await response;
        expect(received.status()).toBe(200);
        if (i === 0) {
          expect(limitedBody).toBeTruthy();
          expect(received.request().postData()).toBe(limitedBody);
        }
        view = (await received.json()).session;
        if (freshSession) {
          expect(view.current).toBeNull();
          view = await (await freshSession).json();
        }
        expect(view.session.status).toBe("active");
        expect(view.graph.state.current_root).toBe(1);
        expect(view.graph.state.answered_questions).toBe(0);
        expect(view.graph.state.completed_root_ids || []).toHaveLength(0);
        roots.add(view.current.material_id);
      }
      expect(roots.size).toBeGreaterThan(10);
      await expect(page.getByTestId("completed-roots")).toHaveText("0");
      await expect(
        page.locator(".fidelity-interview-bank-warning"),
      ).toHaveCount(0);
      const question = view.current.question[0].value;
      await page.reload();
      await expect(page.locator(".learning-front h2")).toHaveAccessibleName(
        question,
      );
    }
    await page
      .getByRole("button", { name: "End interview", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Подтвердить завершение", exact: true })
      .click();
    await expect(page.locator(".summary-card")).toBeVisible();
    await page
      .getByRole("button", { name: "Новое занятие", exact: true })
      .click();
  }
  expect(
    await (
      await page.request.get("/api/v1/training/plans", { headers })
    ).json(),
  ).toEqual(plansBefore);
  await page.goto(`/folders/${library.folders[0].id}`);
  await page.getByLabel("Настройки папки", { exact: true }).click();
  await page.getByRole("button", { name: "Edit folder", exact: true }).click();
  await page.locator(".folder-editor-additional > summary").click();
  for (const width of [320, 360, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 900 });
    const dialog = page.getByRole("dialog", {
      name: "Редактировать папку",
      exact: true,
    });
    for (const label of ["Save changes", "Отмена", "Delete folder"]) {
      const button = dialog.getByRole("button", { name: label, exact: true });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport();
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBeTruthy();
  }
  expect(errors).toEqual([]);
});

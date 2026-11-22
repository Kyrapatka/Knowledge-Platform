import { expect, test, type Page } from "@playwright/test";
async function seed(page: Page) {
  // Optional pacing for the local QA server's unchanged registration limit.
  const interval = Number(process.env.ATLAS_QA_AUTH_INTERVAL_MS || 0);
  if (interval > 0)
    await new Promise((resolve) => setTimeout(resolve, interval));
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  const auth = await page.evaluate(async () => {
    const r = await fetch("/api/v1/auth/browser/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: `vf${Date.now().toString(36)}${Math.random().toString(36).slice(2, 4)}`,
        password: "FidelityTest2026!",
      }),
    });
    if (!r.ok) throw Error("Register " + r.status);
    return r.json();
  });
  const headers = { Authorization: `Bearer ${auth.access_token}` };
  const response = await page.request.post("/api/v1/folders", {
    headers,
    data: { title: "Fidelity collection", template_key: "english_words" },
  });
  expect(response.status()).toBe(201);
  const folder = await response.json();
  const material = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: { foreign: "evidence", native: "доказательство" },
        metadata: { topic: "QA" },
        difficulty: "easy",
      },
    },
  );
  expect(material.status()).toBe(201);
  await page.reload();
  await page.locator(".folder-card").first().waitFor();
  return { folder, headers };
}

async function completeRecall(
  page: Page,
  folderId: string,
  headers: Record<string, string>,
) {
  const started = await page.request.post("/api/v1/training/combined", {
    headers,
    data: { sources: [{ folder_id: folderId }] },
  });
  expect(started.status()).toBe(200);
  let current = await started.json();
  for (let n = 0; current.current && n < 20; n++) {
    const card = current.current.presentation;
    const answer = await page.request.post(
      `/api/v1/training/sessions/${current.current.session_id}/actions`,
      {
        headers,
        data: {
          command_id: crypto.randomUUID(),
          presentation_id: card.id,
          expected_version: card.progress_version,
          action: "correct",
        },
      },
    );
    expect(answer.status()).toBe(200);
    current = await (
      await page.request.post("/api/v1/training/combined/current", {
        headers,
        data: {
          session_ids: current.sessions.map(
            (s: { session: { id: string } }) => s.session.id,
          ),
        },
      })
    ).json();
  }
  expect(current.current).toBeNull();
  return current;
}

test("Home resumes the real session without grading and tolerates malformed saved shortcuts", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  const started = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/training/combined" &&
      r.request().method() === "POST",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const original = await (await started).json();
  await expect(page.locator(".focus-page")).toBeVisible();
  const trainingCalls: string[] = [],
    errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/v1/training/"))
      trainingCalls.push(r.url());
  });
  await page.getByRole("link", { name: "Главная", exact: true }).click();
  await expect(page.locator(".home-v1")).toBeVisible();
  const resume = page.getByRole("button", {
    name: "Вернуться к занятию",
    exact: true,
  });
  await expect(resume).toBeVisible();
  const library = await (
    await page.request.get("/api/v1/library", { headers })
  ).json();
  await expect(
    page.getByRole("heading", {
      name: `К повторению · ${library.totals.due_count}`,
      exact: true,
    }),
  ).toBeVisible();
  expect(trainingCalls).toEqual([]);
  const restored = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/v1/training/combined/current",
  );
  await resume.click();
  const actual = await (await restored).json();
  expect(
    actual.sessions.map((s: { session: { id: string } }) => s.session.id),
  ).toEqual(
    original.sessions.map((s: { session: { id: string } }) => s.session.id),
  );
  expect(actual.summary).toEqual(original.summary);
  await expect(page.locator(".focus-page")).toBeVisible();
  await page.reload();
  await expect(page.locator(".focus-page")).toBeVisible();
  for (const malformed of [
    {},
    [],
    { session_ids: null, sources: [] },
    { session_ids: [123], sources: [] },
    { session_ids: ["invalid"], sources: [null] },
  ]) {
    await page.evaluate((value) => {
      const key = Object.keys(localStorage).find((k) =>
        /^knowledge:training:[^:]+$/.test(k),
      );
      if (!key) throw Error("Missing real saved training shortcut");
      localStorage.setItem(key, JSON.stringify(value));
    }, malformed);
    await page.goto("/home");
    await expect(page.locator(".home-v1")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Вернуться к занятию", exact: true }),
    ).toHaveCount(0);
    await page.goto("/training");
    await expect(page.locator(".practice-welcome")).toBeVisible();
    await expect(page.locator(".focus-page")).toHaveCount(0);
  }
  expect(errors).toEqual([]);
  expect(
    (
      await (
        await page.request.get(
          "/api/v1/statistics?days=7&timezone=Europe%2FMoscow",
          { headers },
        )
      ).json()
    ).totals.answers,
  ).toBe(0);
  await page.screenshot({
    path: info.outputPath("malformed-shortcut-recovery.png"),
  });
});

test("real folder workspace retains identity, server progress, preview and material save", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  const collection = await page.request.get(
    `/api/v1/library/folders/${folder.id}/materials`,
    { headers },
  );
  const initial = (await collection.json()).items[0];
  await page.goto(`/folders/${folder.id}`);
  const row = page.locator(`[data-material-id="${initial.id}"]`);
  await expect(row).toBeVisible();
  const original = await row.elementHandle();
  await page
    .getByRole("button", { name: "Подробная таблица", exact: true })
    .click();
  await expect(
    page.getByRole("table", { name: "Материалы", exact: true }),
  ).toBeVisible();
  await expect(row).toContainText("Не начато");
  expect(await row.evaluate((node, old) => node === old, original)).toBe(true);
  await page
    .getByRole("button", { name: "Компактный список", exact: true })
    .click();
  await row.getByRole("checkbox").check();
  await expect(
    page.getByRole("region", { name: "Material bulk actions" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Скрыть выделение", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Показать выделение", exact: true })
    .click();
  await expect(row.getByRole("checkbox")).not.toBeChecked();
  await row.locator(".material-row-open").click();
  const preview = page.getByRole("complementary", { name: "Material preview" });
  await expect(preview).toContainText("доказательство");
  await preview
    .getByRole("button", { name: "Редактировать", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Native", { exact: true })
    .fill("проверено через реальный сервер");
  await dialog
    .getByRole("button", { name: "Save material", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const persisted = await page.request.get(
    `/api/v1/folders/${folder.id}/materials/${initial.id}`,
    { headers },
  );
  expect(persisted.status()).toBe(200);
  const saved = await persisted.json();
  expect(saved.values.native).toBe("проверено через реальный сервер");
  expect(saved.values.foreign).toBe(initial.values.foreign);
  expect(saved.difficulty).toBe(initial.difficulty);
  await page
    .getByRole("button", { name: "Подробная таблица", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("table", { name: "Материалы", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("real-workspace.png"),
    fullPage: true,
  });
});

test("material editor preserves its draft after forbidden and conflict responses, then saves through the real API", async ({
  page,
}) => {
  const { folder, headers } = await seed(page);
  const collection = await page.request.get(
    `/api/v1/library/folders/${folder.id}/materials`,
    { headers },
  );
  const initial = (await collection.json()).items[0];
  const path = `/api/v1/folders/${folder.id}/materials/${initial.id}`;
  await page.goto(`/folders/${folder.id}`);
  await page.locator(".material-row-open").first().click();
  await page
    .getByRole("complementary", { name: "Material preview" })
    .getByRole("button", { name: "Редактировать", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("Native", { exact: true });
  const draft = "Черновик сохраняется при отказе сервера";
  await field.fill(draft);
  // Inject only the failed HTTP writes. All readback and the final save use Go.
  for (const status of [403, 409]) {
    const rejectWrite = async (route: import("@playwright/test").Route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      return route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({
          error: status === 403 ? "forbidden" : "conflict",
          message: `QA injected HTTP ${status}`,
        }),
      });
    };
    await page.route(`**${path}`, rejectWrite);
    await dialog.getByRole("button", { name: "Save material" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      `QA injected HTTP ${status}`,
    );
    await expect(field).toHaveValue(draft);
    await expect(
      dialog.getByRole("button", { name: "Save material" }),
    ).toBeEnabled();
    const unchanged = await page.request.get(path, { headers });
    expect(unchanged.status()).toBe(200);
    expect((await unchanged.json()).values.native).toBe(initial.values.native);
    await page.unroute(`**${path}`, rejectWrite);
  }
  const response = page.waitForResponse(
    (r) => r.url().endsWith(path) && r.request().method() === "PATCH",
  );
  await dialog.getByRole("button", { name: "Save material" }).click();
  expect((await response).status()).toBe(200);
  await expect(dialog).not.toBeVisible();
  const persisted = await page.request.get(path, { headers });
  expect((await persisted.json()).values.native).toBe(draft);
  await page.reload();
  await page.locator(".material-row-open").first().click();
  await expect(page.locator('[data-testid="material-preview"]')).toContainText(
    draft,
  );
});

test("donor material drawer preserves every active schema and metadata field across all templates", async ({
  page,
}) => {
  test.setTimeout(120000);
  const { headers } = await seed(page);
  for (const kind of ["english_words", "interview_questions", "formulas"]) {
    const created = await page.request.post("/api/v1/folders", {
      headers,
      data: { title: `Schema fidelity ${kind}`, template_key: kind },
    });
    expect(created.status()).toBe(201);
    const folder = await created.json();
    const config = structuredClone(folder.config);
    config.schema.fields.push({
      key: "custom_fidelity",
      label: "Custom content",
      active: true,
      required: true,
    });
    config.metadata_schema.fields.push({
      key: "custom_fidelity_meta",
      label: "Custom metadata",
      active: true,
      required: false,
    });
    const workshop = await page.request.patch(
      `/api/v1/folders/${folder.id}/workshop`,
      { headers, data: { expected_version: folder.config_version, config } },
    );
    expect(workshop.status()).toBe(200);
    const values = Object.fromEntries(
      config.schema.fields
        .filter((f: { active: boolean }) => f.active)
        .map((f: { key: string }) => [f.key, `Original ${f.key}`]),
    );
    const metadata = Object.fromEntries(
      config.metadata_schema.fields
        .filter((f: { active: boolean }) => f.active)
        .map((f: { key: string }) => [
          f.key,
          f.key === "topic" ? "QA" : `Metadata ${f.key}`,
        ]),
    );
    const response = await page.request.post(
      `/api/v1/folders/${folder.id}/materials`,
      { headers, data: { values, metadata, difficulty: "medium" } },
    );
    expect(response.status()).toBe(201);
    const material = await response.json();
    let profile: Record<string, unknown> | undefined;
    if (kind === "interview_questions") {
      const path = `/api/v1/folders/${folder.id}/interview/questions/${material.id}/profile`;
      const initial = await (await page.request.get(path, { headers })).json();
      const savedProfile = await page.request.put(path, {
        headers,
        data: {
          ...initial,
          topic: metadata.topic,
          expected_version: initial.profile_version || 0,
        },
      });
      expect(savedProfile.status()).toBe(200);
      // Read the persisted baseline, including PostgreSQL timestamp precision/timezone.
      profile = await (await page.request.get(path, { headers })).json();
    }
    await page.goto(`/folders/${folder.id}`);
    await page.getByRole("button", { name: /^Действия материала:/ }).click();
    await page
      .getByRole("button", { name: "Редактировать материал", exact: true })
      .click();
    const dialog = page.locator("dialog[open]");
    await dialog.locator("details").evaluateAll((nodes) =>
      nodes.forEach((n) => {
        n.open = true;
      }),
    );
    for (const field of config.schema.fields.filter(
      (f: { active: boolean }) => f.active,
    ))
      await expect(dialog.getByLabel(field.label, { exact: true })).toHaveValue(
        values[field.key],
      );
    for (const field of config.metadata_schema.fields.filter(
      (f: { active: boolean }) => f.active,
    ))
      await expect(dialog.getByLabel(field.label, { exact: true })).toHaveValue(
        metadata[field.key],
      );
    await dialog
      .getByLabel("Custom content", { exact: true })
      .fill("Changed **markdown** and $x^2$");
    await dialog
      .getByLabel("Custom metadata", { exact: true })
      .fill("Changed metadata");
    await dialog
      .getByRole("button", { name: "Предпросмотр", exact: true })
      .click();
    await expect(dialog.locator(".material-content")).toContainText(
      "Changed markdown",
    );
    await dialog
      .getByRole("button", { name: "Save material", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    const saved = await (
      await page.request.get(
        `/api/v1/folders/${folder.id}/materials/${material.id}`,
        { headers },
      )
    ).json();
    expect(saved.values).toEqual({
      ...values,
      custom_fidelity: "Changed **markdown** and $x^2$",
    });
    expect(saved.metadata).toEqual({
      ...metadata,
      custom_fidelity_meta: "Changed metadata",
    });
    expect(saved.difficulty).toBe("medium");
    if (profile) {
      const after = await (
        await page.request.get(
          `/api/v1/folders/${folder.id}/interview/questions/${material.id}/profile`,
          { headers },
        )
      ).json();
      for (const key of Object.keys(profile).filter(
        (k) => !["profile_version", "updated_at"].includes(k),
      ))
        expect(after[key]).toEqual(
          key === "topic" ? metadata.topic : profile[key],
        );
    }
  }
});

test("Atlas bulk delete requires confirmation and the real server removes the selected folder", async ({
  page,
}) => {
  const { folder, headers } = await seed(page);
  await page
    .getByRole("checkbox", { name: `Select ${folder.title}`, exact: true })
    .check();
  await page
    .getByRole("region", { name: "Folder bulk actions" })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  const before = await page.request.get(`/api/v1/folders/${folder.id}`, {
    headers,
  });
  expect(before.status()).toBe(200);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm delete folders", exact: true })
    .click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.locator(".folder-card")).toHaveCount(0);
  const after = await page.request.get(`/api/v1/folders/${folder.id}`, {
    headers,
  });
  expect(after.status()).toBe(404);
});

test("folder editor saves real workshop and local appearance, preserves other folders and reload", async ({
  page,
}) => {
  const { folder, headers } = await seed(page);
  const control = await page.request.post("/api/v1/folders", {
    headers,
    data: { title: "Control collection", template_key: "english_words" },
  });
  expect(control.status()).toBe(201);
  const other = await control.json();
  await page.reload();
  await page
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Настройки папки", exact: true })
    .click();
  const dialog = page.locator("dialog[open]");
  await dialog
    .getByLabel("Description optional", { exact: true })
    .fill("Saved production description");
  await dialog
    .getByRole("button", { name: "Цвет: Красный", exact: true })
    .click();
  await dialog
    .locator(".folder-style-option")
    .filter({ hasText: "Tinted" })
    .click();
  await dialog
    .getByLabel("Точное значение интенсивности", { exact: true })
    .fill("145");
  await dialog
    .getByLabel("Точное значение интенсивности", { exact: true })
    .press("Tab");
  await dialog
    .getByRole("button", { name: "Иконка: Сервер", exact: true })
    .click();
  await dialog
    .getByRole("combobox", { name: "Подложка иконки", exact: true })
    .click();
  await page.getByRole("option", { name: "Круглая", exact: true }).click();
  await dialog.locator(".folder-editor-additional>summary").click();
  const contentField = dialog.getByLabel("Label for foreign", { exact: true });
  await contentField.fill("Foreign renamed by workshop");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const persisted = await (
    await page.request.get(`/api/v1/folders/${folder.id}`, { headers })
  ).json();
  expect(persisted.description).toBe("Saved production description");
  expect(
    persisted.config.schema.fields.find(
      (f: { key: string }) => f.key === "foreign",
    ).label,
  ).toBe("Foreign renamed by workshop");
  const preferences = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) =>
        k.startsWith("knowledge:library-preferences:"),
      );
      return JSON.parse(localStorage.getItem(key!) || "{}");
    });
  const saved = await preferences();
  expect(saved.folders[folder.id].atlasAppearance).toMatchObject({
    color: "red",
    style: "tinted",
    intensity: 145,
    icon: "server",
    shape: "circle",
  });
  expect(saved.folders[other.id]?.atlasAppearance).toBeUndefined();
  await page.reload();
  const card = page.locator(`[data-folder-card-id="${folder.id}"]`);
  await expect(card.locator(".shape-circle")).toBeVisible();
  await expect(card.locator(".folder-style-tinted")).toBeVisible();
  expect(
    (await preferences()).folders[folder.id].atlasAppearance,
  ).toMatchObject({ intensity: 145, icon: "server", shape: "circle" });
  await card
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Настройки папки", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Сохранить для всех", exact: true })
    .click();
  await expect(
    page.locator(`[data-folder-card-id="${other.id}"] .folder-style-tinted`),
  ).toBeAttached();
  await dialog.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await expect(
    page.locator(`[data-folder-card-id="${other.id}"] .folder-style-tinted`),
  ).toBeVisible();
});
test("real Library retains four views, selection identity, favorites, preview and editor save", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(page.locator(".folder-card")).toHaveCount(1);
  const card = await page.locator(".folder-card").elementHandle();
  const selected = page.getByRole("checkbox", {
    name: `Select ${folder.title}`,
    exact: true,
  });
  await selected.check();
  for (const name of ["Компактная сетка", "Плотная сетка", "Список", "Сетка"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(selected).toBeChecked();
    expect(
      await card!.evaluate((n) => n === document.querySelector(".folder-card")),
    ).toBe(true);
  }
  await selected.uncheck();
  await page
    .getByRole("button", { name: `Favorite ${folder.title}`, exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: `Unfavorite ${folder.title}`,
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Избранное", exact: true }).click();
  await expect(page.locator(".folder-card")).toHaveCount(1);
  const menu = page.getByRole("button", {
    name: `Действия папки ${folder.title}`,
    exact: true,
  });
  await menu.click();
  await page
    .getByRole("button", { name: `Preview ${folder.title}`, exact: true })
    .click();
  await expect(
    page.getByRole("complementary", { name: "Folder preview" }),
  ).toContainText("доказательство");
  await page
    .getByRole("button", { name: "Close folder preview", exact: true })
    .click();
  await menu.click();
  await page
    .getByRole("button", { name: "Настройки папки", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: /Description/ })
    .fill("Changed through Atlas");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const stored = await page.request.get(`/api/v1/folders/${folder.id}`, {
    headers,
  });
  expect(stored.status()).toBe(200);
  expect((await stored.json()).description).toBe("Changed through Atlas");
  await page.screenshot({
    path: info.outputPath("library-controls.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("mobile menu starts a real training session and inline difficulty persists", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const { folder, headers } = await seed(page);
  await page
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: `Train ${folder.title}`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await expect(page.locator(".focus-page")).toBeVisible();
  const difficulty = page
    .getByRole("group", { name: "Сложность материала", exact: true })
    .getByRole("button", { name: "Сложная", exact: true });
  await expect(difficulty).toBeEnabled();
  await difficulty.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Сохранено" }),
  ).toBeVisible();
  const materials = await page.request.get(
    `/api/v1/library/folders/${folder.id}/materials`,
    { headers },
  );
  expect(materials.status()).toBe(200);
  expect((await materials.json()).items[0].difficulty).toBe("hard");
  await page.screenshot({
    path: info.outputPath("mobile-training.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  const grade = page.waitForResponse(
    (r) => r.url().endsWith("/actions") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Вперёд по вопросам", exact: true })
    .click();
  expect((await grade).ok()).toBeTruthy();
});

test("real formula exercise retains KaTeX, worked support and the actual exercise answer", async ({
  page,
}) => {
  const { headers } = await seed(page);
  const response = await page.request.post("/api/v1/folders", {
    headers,
    data: { title: "Formula QA", template_key: "formulas" },
  });
  expect(response.status()).toBe(201);
  const folder = await response.json();
  const values = Object.fromEntries(
    folder.config.schema.fields
      .filter((field: { active: boolean }) => field.active)
      .map((field: { key: string }) => [
        field.key,
        field.key === "formula"
          ? "x^2"
          : field.key === "name"
            ? "Square formula"
            : "Supporting information",
      ]),
  );
  const created = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    { headers, data: { values, difficulty: "easy" } },
  );
  expect(created.status()).toBe(201);
  const material = await created.json();
  const exercise = await page.request.post(
    `/api/v1/materials/${material.id}/exercises`,
    {
      headers,
      data: {
        problem: "Вычислите $x^2$ при $x=3$.",
        answer: "9",
        solution: "Подставьте $x=3$; получим $9$.",
        hint: "Квадрат числа",
      },
    },
  );
  expect(exercise.status()).toBe(201);
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  const started = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/combined") && r.request().method() === "POST",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const view = await (await started).json();
  expect(view.current.presentation.practice_mode).toBe("worked");
  await expect(
    page.locator('.learning-front [data-field="exercise_problem"] .katex'),
  ).toHaveCount(2);
  await expect(
    page.locator('.learning-front [data-field="exercise_solution"]'),
  ).toContainText("Подставьте");
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click({ position: { x: 90, y: 50 } });
  await expect(page.locator(".learning-back .answer-content")).toHaveText("9");
  await expect(page.locator(".training-answer-sections")).toContainText(
    "Solution",
  );
});

test("revealed Focus Next grades once, history never grades and Undo remains server-owned", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  const second = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: { foreign: "proof", native: "подтверждение" },
        difficulty: "easy",
      },
    },
  );
  expect(second.status()).toBe(201);
  await page.reload();
  await page
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: `Train ${folder.title}`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const next = page.getByRole("button", {
    name: "Вперёд по вопросам",
    exact: true,
  });
  await expect(next).toBeDisabled();
  const writes: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/actions"))
      writes.push(r.postDataJSON());
  });
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  const updated = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/combined/current") &&
      r.request().method() === "POST",
  );
  await next.click({ clickCount: 2 });
  const current = await (await updated).json();
  expect(current.summary.correct).toBe(1);
  expect(current.summary.wrong).toBe(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].action).toBe("correct");
  await expect(
    page.getByRole("button", { name: "Flip to answer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Назад по вопросам", exact: true })
    .click();
  await expect(page.locator(".slot-current .learning-card")).toHaveAttribute(
    "data-side",
    "answer",
  );
  await expect(
    page.getByRole("button", { name: "Correct", exact: true }),
  ).toBeDisabled();
  await page.locator("body").press("2");
  await expect(page.locator(".training-nav-bottom")).toContainText(
    "История просмотра",
  );
  expect(writes).toHaveLength(1);
  await next.click();
  await expect(page.locator(".training-nav-bottom")).toContainText(
    "Текущая карточка",
  );
  expect(writes).toHaveLength(1);
  const undone = page.waitForResponse((r) =>
    r.url().endsWith("/training/combined/undo"),
  );
  await page
    .getByRole("button", { name: "Undo last answer", exact: true })
    .click();
  expect((await (await undone).json()).summary.correct).toBe(0);
  await page
    .getByRole("button", { name: "Действия текущего материала", exact: true })
    .click();
  await expect(
    page.getByRole("menu", { name: "Действия текущего материала" }),
  ).toBeVisible();
  await page.keyboard.press("2");
  expect(writes).toHaveLength(1);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: info.outputPath("focus-real-undo.png") });
});

test("Focus summary keeps real review counts, the active plan, reload and server Undo", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  await page
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: `Train ${folder.title}`, exact: true })
    .click();
  const started = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/combined") && r.request().method() === "POST",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  let current = await (await started).json();
  for (let n = 0; current.current && n < 20; n++) {
    await expect(
      page.getByRole("button", { name: "Correct", exact: true }),
    ).toBeEnabled();
    const updated = page.waitForResponse(
      (r) =>
        r.url().endsWith("/training/combined/current") &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Correct", exact: true }).click();
    current = await (await updated).json();
  }
  expect(current.current).toBeNull();
  expect(current.summary.correct).toBeGreaterThan(0);
  const summary = page.getByRole("region", {
    name: "Итоги тренировки",
    exact: true,
  });
  await expect(summary).toBeVisible();
  await expect(summary.locator('[data-summary="correct"] strong')).toHaveText(
    String(current.summary.correct),
  );
  await expect(summary.locator('[data-summary="wrong"] strong')).toHaveText(
    String(current.summary.wrong),
  );
  await expect(summary.locator('[data-summary="materials"] strong')).toHaveText(
    String(current.summary.materials_reviewed),
  );
  await expect(summary).toContainText("Следующее повторение");
  const id = current.sessions[0].session.id;
  expect(
    (
      await (
        await page.request.get(`/api/v1/training/sessions/${id}`, { headers })
      ).json()
    ).session.status,
  ).toBe(current.sessions[0].session.status);
  expect(current.sessions[0].session.status).toBe("completed");
  expect(
    (
      await (
        await page.request.get(
          `/api/v1/training/plans/${current.sessions[0].plan.id}`,
          { headers },
        )
      ).json()
    ).status,
  ).toBe("active");
  await page.reload();
  await expect(summary).toBeVisible();
  await expect(summary.locator('[data-summary="correct"] strong')).toHaveText(
    String(current.summary.correct),
  );
  const undone = page.waitForResponse((r) =>
    r.url().endsWith("/training/combined/undo"),
  );
  await summary
    .getByRole("button", { name: "Undo last answer", exact: true })
    .click();
  const restored = await (await undone).json();
  expect(restored.summary.correct).toBe(current.summary.correct - 1);
  await expect(
    page.getByRole("button", { name: "Flip to answer", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("focus-summary-real-undo.png"),
  });
});

test("Focus Finish shows real results without finishing the server plan and can resume or Undo", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await expect(page.locator(".focus-page")).toBeVisible();
  const mutations: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      /\/training\/.*(?:actions|finish|undo)$/.test(
        new URL(request.url()).pathname,
      )
    )
      mutations.push(new URL(request.url()).pathname);
  });
  await page.getByRole("button", { name: "Wrong", exact: true }).click();
  const finish = page.getByRole("button", { name: "Завершить", exact: true });
  await expect(finish).toBeEnabled();
  expect(mutations).toHaveLength(1);
  const materialId = await page
    .locator(".slot-current .learning-card")
    .getAttribute("data-material-id");
  const statsURL = "/api/v1/statistics?days=7&timezone=Europe%2FMoscow";
  const before = await (await page.request.get(statsURL, { headers })).json();
  expect(before.totals.answers).toBe(1);
  await finish.click();
  const summary = page.getByRole("region", {
    name: "Итоги тренировки",
    exact: true,
  });
  await expect(summary).toBeVisible();
  await expect(
    summary.getByRole("heading", { name: "Итоги тренировки", exact: true }),
  ).toBeFocused();
  await expect(summary.locator('[data-summary="wrong"] strong')).toHaveText(
    "1",
  );
  await expect(summary.locator('[data-summary="correct"] strong')).toHaveText(
    "0",
  );
  await expect(summary.locator(".focus-next-review")).toHaveCount(0);
  await expect(page.locator(".focus-page")).toHaveCount(0);
  await page.keyboard.press("1");
  await page.keyboard.press("2");
  await page.keyboard.press("Space");
  expect(mutations).toHaveLength(1);
  const unchanged = await (
    await page.request.get(statsURL, { headers })
  ).json();
  expect(unchanged.totals).toEqual(before.totals);
  await page.screenshot({ path: info.outputPath("manual-focus-summary.png") });
  await summary
    .getByRole("button", { name: "Продолжить тренировку", exact: true })
    .click();
  await expect(page.locator(".focus-page")).toBeVisible();
  await expect(finish).toBeEnabled();
  await expect(page.locator(".slot-current .learning-card")).toHaveAttribute(
    "data-material-id",
    materialId!,
  );
  expect(mutations).toHaveLength(1);
  await finish.click();
  await summary
    .getByRole("button", { name: "Undo last answer", exact: true })
    .click();
  await expect(page.locator(".focus-page")).toBeVisible();
  await expect(finish).toBeEnabled();
  const undone = await (await page.request.get(statsURL, { headers })).json();
  expect(undone.totals.answers).toBe(0);
  expect(mutations.filter((path) => path.endsWith("/finish"))).toEqual([]);
  await finish.click();
  await summary
    .getByRole("link", { name: "В библиотеку", exact: true })
    .click();
  await page.getByRole("link", { name: "Training", exact: true }).click();
  await expect(page.locator(".focus-page")).toBeVisible();
  await page.reload();
  await expect(page.locator(".focus-page")).toBeVisible();
  expect(
    (await (await page.request.get(statsURL, { headers })).json()).totals
      .answers,
  ).toBe(0);
});

test("Atlas interview retains every server answer field, one grade, reload, Undo and explicit finish without SRS changes", async ({
  page,
}, info) => {
  const { headers } = await seed(page);
  const created = await page.request.post("/api/v1/folders", {
    headers,
    data: { title: "Interview fidelity", template_key: "interview_questions" },
  });
  expect(created.status()).toBe(201);
  const folder = await created.json();
  const config = structuredClone(folder.config);
  config.schema.fields.push({
    key: "custom_fidelity",
    label: "Custom evidence",
    active: true,
    required: false,
  });
  config.card.answer_fields.push("custom_fidelity");
  expect(
    (
      await page.request.patch(`/api/v1/folders/${folder.id}/workshop`, {
        headers,
        data: { expected_version: folder.config_version, config },
      })
    ).status(),
  ).toBe(200);
  const values = Object.fromEntries(
    config.schema.fields
      .filter((f: { active: boolean }) => f.active)
      .map((f: { key: string }) => [
        f.key,
        f.key === "custom_fidelity"
          ? "Preserved **custom evidence** $x^2$"
          : f.key === "answer"
            ? "Actual **detailed answer** $x^2$"
            : `Actual ${f.key}`,
      ]),
  );
  const material = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: { values, metadata: { topic: "QA" }, difficulty: "medium" },
    },
  );
  expect(material.status()).toBe(201);
  const before = await (
    await page.request.get("/api/v1/training/plans", { headers })
  ).json();
  const graphConfig = await (
    await page.request.get("/api/v1/training/interview-graph/config", {
      headers,
    })
  ).json();
  const start = await page.request.post("/api/v1/training/mock-interviews", {
    headers,
    data: {
      command_id: crypto.randomUUID(),
      sources: [{ folder_id: folder.id }],
      config: { ...graphConfig, include_draft: true, question_limit: 4 },
    },
  });
  expect(start.status()).toBe(200);
  const initial = await start.json();
  // Graph presentations deliberately expose three fixed reference fields.
  // Custom schema values stay in the material and are not fabricated into this DTO.
  expect(initial.current.answer.map((f: { key: string }) => f.key)).toEqual([
    "short_answer",
    "answer",
    "sources",
  ]);
  await page.goto("/interview");
  const dismissWarning = page.getByRole("button", {
    name: "Dismiss bank testing warning",
    exact: true,
  });
  await expect(dismissWarning).toBeVisible();
  await dismissWarning.click();
  await expect(dismissWarning).toHaveCount(0);
  await page.reload();
  await expect(dismissWarning).toBeVisible();
  await expect(page.locator(".learning-card")).toHaveAttribute(
    "data-material-id",
    initial.current.material_id,
  );
  await dismissWarning.click();
  await page
    .getByRole("button", { name: "Reveal Answer", exact: true })
    .click();
  await expect(page.locator(".learning-card")).toHaveAttribute(
    "data-side",
    "answer",
  );
  await page.getByRole("button", { name: "Полный ответ", exact: true }).click();
  await expect(
    page
      .locator(".training-section-copy")
      .filter({ hasText: "Actual detailed answer" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect(
    page
      .locator(".training-section-copy")
      .filter({ hasText: "Actual sources" }),
  ).toBeVisible();
  await expect(page.locator(".training-section-copy .katex")).toBeVisible();
  const writes: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/actions"))
      writes.push(r.postDataJSON());
  });
  const answered = page.waitForResponse(
    (r) => r.url().endsWith("/actions") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Correct", exact: true })
    .click({ clickCount: 2 });
  const result = await (await answered).json();
  expect(result.session.summary.correct).toBe(1);
  expect(writes).toHaveLength(1);
  await page.reload();
  const undo = page.getByRole("button", {
    name: "Undo last action",
    exact: true,
  });
  await expect(undo).toBeEnabled();
  const undone = page.waitForResponse(
    (r) => r.url().endsWith("/undo") && r.request().method() === "POST",
  );
  await undo.click();
  expect((await (await undone).json()).summary.correct).toBe(0);
  await expect(
    page.getByRole("button", { name: "Reveal Answer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "End interview", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Отмена", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Reveal Answer", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "End interview", exact: true })
    .click();
  const finished = page.waitForResponse((r) =>
    r.url().endsWith(`/sessions/${initial.session.id}/finish`),
  );
  await page
    .getByRole("button", { name: "Подтвердить завершение", exact: true })
    .click();
  expect((await (await finished).json()).session.status).toBe("completed");
  await expect(
    page.getByRole("region", { name: "Итоги интервью", exact: true }),
  ).toBeVisible();
  expect(
    await (
      await page.request.get("/api/v1/training/plans", { headers })
    ).json(),
  ).toEqual(before);
  const materials = await (
    await page.request.get(
      `/api/v1/library/folders/${folder.id}/materials?limit=30`,
      { headers },
    )
  ).json();
  expect(materials.items[0].progress).toBeNull();
  expect(materials.items[0].values.custom_fidelity).toBe(
    values.custom_fidelity,
  );
  await page.screenshot({
    path: info.outputPath("interview-real-summary.png"),
  });
});

test("Atlas interview setup saves versioned server presets, edits defaults and starts their real Deep configuration", async ({
  page,
}, info) => {
  const { headers } = await seed(page);
  const response = await page.request.post("/api/v1/folders", {
    headers,
    data: { title: "Setup Go", template_key: "interview_questions" },
  });
  expect(response.status()).toBe(201);
  const folder = await response.json();
  const values = Object.fromEntries(
    folder.config.schema.fields
      .filter((f: { active: boolean }) => f.active)
      .map((f: { key: string }) => [f.key, `Setup ${f.key}`]),
  );
  expect(
    (
      await page.request.post(`/api/v1/folders/${folder.id}/materials`, {
        headers,
        data: { values, metadata: { topic: "go" }, difficulty: "medium" },
      })
    ).status(),
  ).toBe(201);
  await page.goto("/interview");
  await page.locator(".presets > summary").click();
  await page
    .getByRole("button", { name: "Create preset", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Backend routine");
  await dialog.getByRole("checkbox", { name: /Setup Go/ }).check();
  await dialog
    .getByRole("checkbox", { name: "Save Mock default settings", exact: true })
    .check();
  await dialog
    .getByRole("group", { name: "Режим интервью", exact: true })
    .getByRole("button", { name: "Deep", exact: true })
    .click();
  await dialog
    .getByRole("group", { name: "Глубина интервью", exact: true })
    .getByRole("button", { name: "3", exact: true })
    .click();
  await dialog
    .getByRole("spinbutton", { name: "Questions", exact: true })
    .fill("12");
  await dialog.getByText("Дополнительные настройки", { exact: true }).click();
  await dialog
    .getByRole("checkbox", {
      name: "Bank testing mode / Include drafts",
      exact: true,
    })
    .check();
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/mock-presets") &&
      r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: "Save preset", exact: true })
    .click();
  const preset = await (await saved).json();
  expect(preset.settings.interview_mode).toBe("deep");
  expect(preset.settings.depth_level).toBe(3);
  expect(preset.settings.question_limit).toBe(12);
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await page.locator(".presets > summary").click();
  await page.getByRole("checkbox", { name: /Backend routine/ }).check();
  await expect(
    page
      .getByRole("group", { name: "Режим интервью", exact: true })
      .getByRole("button", { name: "Deep", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("spinbutton", { name: "Questions", exact: true })
    .fill("13");
  const changed = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/mock-presets/${preset.id}`) &&
      r.request().method() === "PUT",
  );
  await page
    .getByRole("button", { name: "Сохранить изменения в пресет", exact: true })
    .click();
  const updated = await (await changed).json();
  expect(updated.version).toBe(preset.version + 1);
  expect(updated.settings.question_limit).toBe(13);
  const stored = await (
    await page.request.get(`/api/v1/training/mock-presets/${preset.id}`, {
      headers,
    })
  ).json();
  expect(stored.settings.question_limit).toBe(13);
  const started = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/mock-interviews") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start Mock", exact: true }).click();
  const startedResponse = await started;
  expect(startedResponse.request().postDataJSON().preset_ids).toEqual([
    preset.id,
  ]);
  const session = await startedResponse.json();
  expect(session.graph.state.config.interview_mode).toBe("deep");
  expect(session.graph.state.config.depth_level).toBe(3);
  expect(session.graph.state.config.question_limit).toBe(13);
  await expect(page.locator(".learning-card")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("interview-server-preset-deep.png"),
  });
});

test("Atlas Home shows real daily counts and favorites, and creates the selected folder template", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  await page
    .getByRole("button", { name: `Favorite ${folder.title}`, exact: true })
    .click();
  await completeRecall(page, folder.id, headers);
  const statistics = await (
    await page.request.get(
      "/api/v1/statistics?days=7&timezone=Europe%2FMoscow",
      { headers },
    )
  ).json();
  const today = statistics.daily.at(-1);
  expect(today.correct).toBeGreaterThan(0);
  await page.reload();
  const homeTrainingReads: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/v1/training/"))
      homeTrainingReads.push(r.method());
  });
  await page.getByRole("link", { name: "Главная", exact: true }).click();
  await expect(page.locator(".home-v1.hp-layout-A")).toBeVisible();
  await page
    .getByRole("group", { name: "Период Home", exact: true })
    .getByRole("button", { name: "Сегодня", exact: true })
    .click();
  await expect(page.locator('[data-home-metric="correct"]')).toHaveText(
    String(today.correct),
  );
  await expect(page.locator('[data-home-metric="wrong"]')).toHaveText(
    String(today.wrong),
  );
  await expect(page.locator('[data-home-metric="materials"]')).toHaveText(
    String(today.materials_reviewed),
  );
  await expect(page.locator(".hp-favourites .folder-card")).toHaveCount(1);
  await expect(page.locator(".hp-favourites")).toContainText(folder.title);
  expect(homeTrainingReads).toEqual([]);
  await page
    .getByRole("button", { name: "О действии: Создать папку", exact: true })
    .click();
  const help = page.locator(".hp-help:popover-open");
  await expect(help).toContainText("сохраняются в вашем аккаунте");
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await page
    .locator(".hp-templates")
    .getByRole("button", { name: "Формулы", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("combobox", { name: "Тип материалов", exact: true }),
  ).toContainText("Формулы");
  await dialog.getByLabel("Folder name", { exact: true }).fill("Home formulas");
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/folders") && r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  const created = await (await saved).json();
  expect(created.template_key).toBe("formulas");
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".hp-sections")).toContainText("Home formulas");
  expect(
    (
      await (
        await page.request.get(`/api/v1/folders/${created.id}`, { headers })
      ).json()
    ).template_key,
  ).toBe("formulas");
  await page.screenshot({
    path: info.outputPath("home-real-metrics-template.png"),
  });
});

test("Atlas Statistics keeps real totals, period navigation, daily history and current folder directions", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { folder, headers } = await seed(page);
  await completeRecall(page, folder.id, headers);
  const expected = await (
    await page.request.get(
      "/api/v1/statistics?days=7&timezone=Europe%2FMoscow",
      { headers },
    )
  ).json();
  expect(expected.totals.answers).toBeGreaterThan(0);
  await page.reload();
  await page.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Масштаб истории", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Период статистики", exact: true })
    .getByRole("button", { name: "7 дней", exact: true })
    .click();
  await expect(page.locator('[data-stat-metric="answers"] strong')).toHaveText(
    String(expected.totals.answers),
  );
  await expect(
    page.locator('[data-stat-metric="materials"] strong'),
  ).toHaveText(String(expected.totals.materials_reviewed));
  await page
    .getByRole("button", { name: "Предыдущий период", exact: true })
    .click();
  await expect(page.locator(".period-navigation")).toContainText("13 / 14");
  await page
    .getByRole("button", { name: "Следующий период", exact: true })
    .click();
  await expect(page.locator(".period-navigation")).toContainText("14 / 14");
  await page
    .getByRole("group", { name: "Масштаб истории", exact: true })
    .getByRole("button", { name: "Недели", exact: true })
    .click();
  await expect(page.locator(".period-navigation")).toContainText("8 / 8");
  await page
    .locator(".period-card.current")
    .getByRole("button", { name: "Подробнее", exact: true })
    .click();
  await expect(page.locator(".period-card.current")).toContainText(
    `Уникальных материалов: ${expected.totals.materials_reviewed}`,
  );
  await page
    .getByRole("group", { name: "Раздел статистики", exact: true })
    .getByRole("button", { name: "История", exact: true })
    .click();
  const row = page.locator(".history-event").first();
  await row.locator("summary").click();
  const day = expected.daily.find((d: { answers: number }) => d.answers > 0);
  await expect(row.locator("time")).toHaveAttribute("datetime", day.date);
  await expect(row).toContainText(`${day.correct} правильно`);
  await expect(row).toContainText("Материалов повторено");
  await page
    .getByRole("group", { name: "Раздел статистики", exact: true })
    .getByRole("button", { name: "Направления", exact: true })
    .click();
  await expect(page.locator(".direction-row")).toContainText(folder.title);
  await expect(page.locator(".direction-row")).toContainText("1 материалов");
  await page.screenshot({
    path: info.outputPath("statistics-real-directions.png"),
  });
});

test("Focus carousel folder override and audio settings persist without grading or changing the current card", async ({
  page,
}) => {
  const { folder } = await seed(page);
  const openFolderSettings = async () => {
    await page
      .getByRole("button", {
        name: `Действия папки ${folder.title}`,
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Настройки папки", exact: true })
      .click();
  };
  await openFolderSettings();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Выключено/ }).click();
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: `Train ${folder.title}`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await expect(page.locator(".training-spatial")).toHaveAttribute(
    "data-carousel",
    "off",
  );
  const materialId = await page
    .locator(".slot-current .learning-card")
    .getAttribute("data-material-id");
  let answers = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/actions")) answers++;
  });
  await page
    .getByRole("button", { name: "Настройки тренировки", exact: true })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Настройки тренировки",
    exact: true,
  });
  await dialog
    .getByRole("checkbox", { name: "Карусель карточек", exact: true })
    .uncheck();
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Действия текущего материала", exact: true })
    .click();
  await page
    .getByRole("menuitem", {
      name: "Настройки папки текущего материала",
      exact: true,
    })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Редактировать папку",
    exact: true,
  });
  await dialog.getByRole("button", { name: /Включено/ }).click();
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(page.locator(".training-spatial")).toHaveAttribute(
    "data-carousel",
    "on",
  );
  const audio = page.getByRole("button", { name: /Звук:/ });
  await audio.focus();
  await page.keyboard.press("ArrowDown");
  const volume = page.getByRole("slider", { name: "Громкость", exact: true });
  await expect(volume).toBeFocused();
  await volume.press("Home");
  for (let step = 0; step < 35; step++) await volume.press("ArrowRight");
  await page.keyboard.press("2");
  await page.keyboard.press("Escape");
  await expect(audio).toBeFocused();
  await page.reload();
  await expect(page.locator(".training-spatial")).toHaveAttribute(
    "data-carousel",
    "on",
  );
  await expect(page.locator(".slot-current .learning-card")).toHaveAttribute(
    "data-material-id",
    materialId!,
  );
  await page.getByRole("button", { name: /Звук:/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("slider", { name: "Громкость", exact: true }),
  ).toHaveValue("35");
  expect(answers).toBe(0);
});

test("training drawer presets persist locally and start the real server with their configured parameters", async ({
  page,
}) => {
  const { folder, headers } = await seed(page);
  let starts = 0;
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      new URL(r.url()).pathname === "/api/v1/training/combined"
    )
      starts++;
  });
  await page.goto("/training");
  await page
    .getByRole("button", { name: "Настройки тренировки", exact: true })
    .click();
  let dialog = page.getByRole("dialog", {
    name: "Настройки тренировки",
    exact: true,
  });
  await dialog
    .getByRole("button", { name: `Configure ${folder.title}`, exact: true })
    .click();
  await dialog.getByLabel("Pool size", { exact: true }).fill("17");
  await dialog.getByLabel("Refill threshold", { exact: true }).fill("4");
  await dialog
    .getByRole("button", { name: "Создать пресет", exact: true })
    .click();
  const preset = page.getByRole("dialog", {
    name: "Создать пресет",
    exact: true,
  });
  await preset
    .getByLabel("Название пресета", { exact: true })
    .fill("Focused real parameters");
  await preset
    .getByRole("button", { name: "Сохранить пресет", exact: true })
    .click();
  await expect(preset).not.toBeVisible();
  await expect(dialog.locator(".training-preset")).toContainText(
    "Focused real parameters",
  );
  expect(starts).toBe(0);
  await dialog.getByLabel("Pool size", { exact: true }).fill("15");
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  await expect(dialog.getByLabel("Pool size", { exact: true })).toHaveValue(
    "17",
  );
  page.once("dialog", (d) => d.accept());
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Настройки тренировки", exact: true })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Настройки тренировки",
    exact: true,
  });
  await expect(dialog.locator(".training-preset")).toContainText(
    "Focused real parameters",
  );
  await dialog.getByRole("button", { name: "Применить", exact: true }).click();
  const started = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/training/combined" &&
      r.request().method() === "POST",
  );
  await dialog
    .getByRole("button", { name: "Start training", exact: true })
    .click({ clickCount: 2 });
  const response = await started;
  expect(response.ok()).toBeTruthy();
  const command = response.request().postDataJSON();
  expect(command.sources).toHaveLength(1);
  expect(command.sources[0]).toMatchObject({
    folder_id: folder.id,
    pool_size: 17,
    refill_threshold: 4,
  });
  const view = await response.json();
  expect(view.sessions[0].pool_size).toBe(1); // One material is currently available.
  expect(view.sessions[0].plan.config).toMatchObject({
    pool_size: 17,
    refill_threshold: 4,
  });
  const persisted = await page.request.get(
    `/api/v1/training/plans/${view.sessions[0].plan.id}`,
    { headers },
  );
  expect(persisted.ok()).toBeTruthy();
  expect((await persisted.json()).config).toMatchObject({
    pool_size: 17,
    refill_threshold: 4,
  });
  expect(starts).toBe(1);
  await expect(page.locator(".focus-page")).toBeVisible();
  expect(await page.locator("dialog form form").count()).toBe(0);
});

test("Focus Next retries a lost real answer with the identical command and one server grade", async ({
  page,
}) => {
  const { folder, headers } = await seed(page);
  await page
    .getByRole("button", {
      name: `Действия папки ${folder.title}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: `Train ${folder.title}`, exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const commands: Record<string, unknown>[] = [];
  let lost = false;
  await page.route("**/training/sessions/*/actions", async (route) => {
    commands.push(route.request().postDataJSON());
    if (!lost) {
      lost = true;
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort("failed");
    } else await route.continue();
  });
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Вперёд по вопросам", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "connection was interrupted",
  );
  await expect(
    page.getByRole("button", { name: "Correct", exact: true }),
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Flip to answer", exact: true }),
  ).toBeVisible();
  expect(commands).toHaveLength(2);
  expect(commands[1]).toEqual(commands[0]);
  const saved = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("knowledge:training:"),
    );
    return JSON.parse(localStorage.getItem(key!)!);
  });
  const response = await page.request.post(
    "/api/v1/training/combined/current",
    { headers, data: { session_ids: saved.session_ids } },
  );
  expect(response.ok()).toBeTruthy();
  const view = await response.json();
  expect(view.summary.correct).toBe(1);
  expect(view.summary.wrong).toBe(0);
  const statistics = await page.request.get("/api/v1/statistics?days=7", {
    headers,
  });
  expect(statistics.ok()).toBeTruthy();
  expect((await statistics.json()).totals.correct).toBe(1);
});

test("donor import wizard edits, undoes and commits once through the real Go API", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  const commands: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      new URL(r.url()).pathname ===
        `/api/v1/folders/${folder.id}/materials/import`
    )
      commands.push(r.postDataJSON());
  });
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page
    .getByLabel("Import source", { exact: true })
    .fill("gamma — гамма\nExample: The gamma wave.\ndelta — дельта");
  await page
    .getByRole("button", { name: "Review import", exact: true })
    .click();
  const native = page.getByLabel("native", { exact: true });
  await native.fill("гамма проверена");
  await native.press("Tab");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(native).toHaveValue("гамма");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(native).toHaveValue("гамма проверена");
  await page.getByRole("button", { name: "Add example", exact: true }).click();
  await page
    .getByLabel("Example 2", { exact: true })
    .fill("Another gamma example.");
  await page
    .getByRole("button", { name: /^Import 2(?: ready)? cards$/ })
    .click();
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click({ clickCount: 2 });
  await expect(
    page.getByRole("heading", { name: "Import complete", exact: true }),
  ).toBeVisible();
  expect(commands).toHaveLength(1);
  const endpoint = `/api/v1/library/folders/${folder.id}/materials?limit=30`;
  const first = await (await page.request.get(endpoint, { headers })).json();
  expect(first.total).toBe(3);
  const gamma = first.items.find(
    (m: { values: Record<string, string> }) => m.values.foreign === "gamma",
  );
  const delta = first.items.find(
    (m: { values: Record<string, string> }) => m.values.foreign === "delta",
  );
  expect(gamma.values.native).toBe("гамма проверена");
  expect(gamma.values.example).toContain("The gamma wave.");
  expect(gamma.values.example).toContain("Another gamma example.");
  expect(delta.values.example || "").toBe("");
  expect(JSON.stringify(commands[0])).not.toContain("empty-example");
  const replay = await page.request.post(
    `/api/v1/folders/${folder.id}/materials/import`,
    { headers, data: commands[0] },
  );
  expect([200, 201]).toContain(replay.status());
  expect((await replay.json()).created).toBe(2);
  expect(
    (await (await page.request.get(endpoint, { headers })).json()).total,
  ).toBe(3);
  await page.screenshot({ path: info.outputPath("real-import-result.png") });
  await page
    .getByRole("button", { name: "Back to folder", exact: true })
    .click();
  await page.reload();
  await expect(page.locator(".material-v2-row")).toHaveCount(3);
});

test("folder import validates edited versioned JSON and atomically creates a real folder once", async ({
  page,
}, info) => {
  const { headers } = await seed(page);
  const calls: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === "POST" && path.startsWith("/api/v1/folders/import"))
      calls.push(path);
  });
  await page
    .getByRole("button", { name: "Import folder", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Импорт папки",
    exact: true,
  });
  const file = {
    format_version: 1,
    folder: {
      name: "Imported through Atlas",
      description: "Actual source file",
      template: "english_words",
    },
    items: [
      { word: "alpha", translation: "альфа" },
      { word: "beta", translation: "бета" },
    ],
  };
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "atlas-real-words.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(
    dialog.getByRole("button", { name: "Check file", exact: true }),
  ).toBeEnabled();
  expect(calls).toEqual([]);
  expect(
    (await (await page.request.get("/api/v1/library", { headers })).json())
      .folders,
  ).toHaveLength(1);
  await dialog.getByRole("button", { name: "Check file", exact: true }).click();
  await expect(dialog.getByLabel("Import preview")).toContainText(
    "Imported through Atlas",
  );
  expect(
    (await (await page.request.get("/api/v1/library", { headers })).json())
      .folders,
  ).toHaveLength(1);
  await dialog.locator(".folder-source-editor>summary").click();
  await dialog
    .getByLabel("JSON папки", { exact: true })
    .fill('{"format_version":');
  await dialog
    .getByRole("button", { name: "Проверить изменения", exact: true })
    .click();
  await expect(dialog.getByRole("alert").first()).toBeVisible();
  expect(
    (await (await page.request.get("/api/v1/library", { headers })).json())
      .folders,
  ).toHaveLength(1);
  file.folder.name = "Edited and imported";
  await dialog
    .getByLabel("JSON папки", { exact: true })
    .fill(JSON.stringify(file));
  await dialog
    .getByRole("button", { name: "Проверить изменения", exact: true })
    .click();
  await expect(dialog.getByLabel("Import preview")).toContainText(
    "Edited and imported",
  );
  await dialog.locator(".import-appearance>summary").click();
  await dialog
    .getByRole("button", { name: "Цвет: Красный", exact: true })
    .click();
  await page.screenshot({
    path: info.outputPath("real-folder-import-preview.png"),
  });
  await dialog
    .getByRole("button", { name: "Import folder", exact: true })
    .click({ clickCount: 2 });
  await expect(
    dialog.getByRole("heading", { name: "Папка импортирована", exact: true }),
  ).toBeVisible();
  expect(calls.filter((p) => p === "/api/v1/folders/import")).toHaveLength(1);
  const library = await (
    await page.request.get("/api/v1/library", { headers })
  ).json();
  expect(library.folders).toHaveLength(2);
  const imported = library.folders.find(
    (f: { title: string }) => f.title === "Edited and imported",
  );
  expect(imported).toBeTruthy();
  expect(imported.material_count).toBe(2);
  const materials = await (
    await page.request.get(
      `/api/v1/library/folders/${imported.id}/materials?limit=30`,
      { headers },
    )
  ).json();
  expect(materials.total).toBe(2);
  expect(
    materials.items
      .map((m: { values: { foreign: string } }) => m.values.foreign)
      .sort(),
  ).toEqual(["alpha", "beta"]);
  await dialog
    .getByRole("button", { name: "Открыть папку", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/folders/${imported.id}$`));
  await expect(page.locator(".material-v2-row")).toHaveCount(2);
  const preferences = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("knowledge:library-preferences:"),
    );
    return JSON.parse(localStorage.getItem(key!) || "{}");
  });
  expect(preferences.folders[imported.id].atlasAppearance.color).toBe("red");
});

test("lost real import response restores the saved command after reload without duplicates", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  const commands: Record<string, unknown>[] = [];
  let lost = false;
  await page.route(
    `**/api/v1/folders/${folder.id}/materials/import`,
    async (route) => {
      commands.push(route.request().postDataJSON());
      const response = await route.fetch();
      expect(
        response.ok(),
        `Real import must commit before its response is lost: HTTP ${response.status()}`,
      ).toBeTruthy();
      const receipt = await response.json();
      expect(receipt.created).toBe(1);
      expect(receipt.items[0].material_id).toBeTruthy();
      if (!lost) {
        lost = true;
        await route.abort("failed");
      } else await route.fulfill({ response });
    },
  );
  await page.goto(`/folders/${folder.id}`);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page
    .getByLabel("Import source", { exact: true })
    .fill("receipt — квитанция");
  await page
    .getByRole("button", { name: "Review import", exact: true })
    .click();
  await page
    .getByRole("button", { name: /^Import 1(?: ready)? card$/ })
    .click();
  await page
    .getByRole("button", { name: "Confirm import", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry same import", exact: true }),
  ).toBeEnabled();
  const endpoint = `/api/v1/library/folders/${folder.id}/materials?limit=30`;
  expect(
    (await (await page.request.get(endpoint, { headers })).json()).total,
  ).toBe(2);
  await page.screenshot({
    path: info.outputPath("real-unconfirmed-import.png"),
  });
  await page.reload();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page
    .getByRole("button", { name: "Restore draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Retry same import", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Import complete", exact: true }),
  ).toBeVisible();
  expect(commands).toHaveLength(2);
  expect(commands[1]).toEqual(commands[0]);
  expect(
    (await (await page.request.get(endpoint, { headers })).json()).total,
  ).toBe(2);
});
test("scoped header search and old section deep links remain functional", async ({
  page,
}) => {
  await seed(page);
  await page
    .getByRole("button", { name: "Поиск по папкам", exact: true })
    .click();
  await page.getByRole("dialog").getByRole("searchbox").fill("Fidelity");
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Fidelity collection", exact: true })
    .click();
  await expect(page).toHaveURL(/\/folders\//);
  await page.goto("/sections/uncategorized");
  await expect(page.locator(".folder-card")).toHaveCount(1);
  await page.reload();
  await expect(page.locator(".folder-card")).toHaveCount(1);
  await page.goto("/sections/invalid-qa-section");
  await expect(
    page.getByRole("heading", { name: "Section not found", exact: true }),
  ).toBeVisible();
});

test("settings preview and future folder defaults persist without changing real learning data", async ({
  page,
}, info) => {
  const { folder, headers } = await seed(page);
  const materialURL = `/api/v1/library/folders/${folder.id}/materials?limit=30`;
  const before = await (
    await page.request.get(materialURL, { headers })
  ).json();
  const statisticsURL = "/api/v1/statistics?days=7&timezone=Europe/Moscow";
  const beforeStatistics = await (
    await page.request.get(statisticsURL, { headers })
  ).json();
  const trainingCalls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/v1/training/"))
      trainingCalls.push(
        request.method() + " " + new URL(request.url()).pathname,
      );
  });
  await page.goto("/settings");
  const preview = page.getByRole("complementary", {
    name: "Предпросмотр оформления",
    exact: true,
  });
  await expect(
    preview.getByRole("searchbox", { name: "Пример поля", exact: true }),
  ).toBeVisible();
  await expect(preview).toContainText("доказательство");
  await preview.getByRole("button", { name: "Правильно", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Предпросмотр" }),
  ).toBeVisible();
  await preview
    .getByRole("group", { name: "Вкладки предпросмотра", exact: true })
    .getByRole("button", { name: "Избранное", exact: true })
    .click();
  await expect(preview.locator(".preview-selected")).toContainText(
    "Избранный элемент",
  );
  await preview
    .getByRole("searchbox", { name: "Пример поля", exact: true })
    .fill("проверка поля");
  await preview
    .getByRole("button", { name: "Очистить: Пример поля", exact: true })
    .click();
  await expect(
    preview.getByRole("searchbox", { name: "Пример поля", exact: true }),
  ).toHaveValue("");
  await page
    .getByRole("group", { name: "Акцентный цвет", exact: true })
    .getByRole("button", { name: "Лавандовый", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Плотность интерфейса", exact: true })
    .getByRole("button", { name: "Компактная", exact: true })
    .click();
  await page
    .getByRole("group", { name: "Уровень анимаций", exact: true })
    .getByRole("button", { name: "Минимальный", exact: true })
    .click();
  const brightness = page.getByRole("slider", {
    name: "Яркость акцента",
    exact: true,
  });
  await brightness.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await expect(brightness).toHaveValue("1");
  await page
    .getByRole("button", { name: "Сбросить яркость акцента", exact: true })
    .click();
  await expect(brightness).toHaveValue("100");
  await page.locator(".controls-folder-defaults > summary").click();
  await page
    .getByRole("button", { name: "Цвет: Красный", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Подложка иконки", exact: true })
    .click();
  await page.getByRole("option", { name: "Круглая", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Сохранить оформление будущих папок",
      exact: true,
    })
    .click();
  await page
    .getByRole("navigation", { name: "Разделы настроек", exact: true })
    .getByRole("button", { name: "Горячие клавиши", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Включить горячие клавиши", exact: true })
    .uncheck();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Поиск по папкам", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("searchbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "lavender");
  await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "minimal");
  await page.goto("/home");
  await page
    .getByRole("button", { name: "Создать папку", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Folder name", { exact: true })
    .fill("Future defaults verified");
  await dialog
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const library = await (
    await page.request.get("/api/v1/library", { headers })
  ).json();
  const created = library.folders.find(
    (f: { title: string }) => f.title === "Future defaults verified",
  );
  expect(created).toBeTruthy();
  const local = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("knowledge:library-preferences:"),
    );
    return JSON.parse(localStorage.getItem(key!) || "{}");
  });
  expect(local.folders[created.id].atlasAppearance).toMatchObject({
    color: "red",
    shape: "circle",
  });
  expect(local.folders[folder.id]?.atlasAppearance?.color).not.toBe("red");
  await page.goto("/settings");
  await page
    .getByRole("button", { name: "Сбросить внешний вид", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Отмена", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "lavender");
  await page
    .getByRole("button", { name: "Сбросить внешний вид", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Подтвердить сброс", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "palette");
  await page
    .getByRole("navigation", { name: "Разделы настроек", exact: true })
    .getByRole("button", { name: "Горячие клавиши", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", {
      name: "Включить горячие клавиши",
      exact: true,
    }),
  ).not.toBeChecked();
  expect(trainingCalls).toEqual([]);
  const after = await (await page.request.get(materialURL, { headers })).json();
  expect(after).toEqual(before);
  const afterStatistics = await (
    await page.request.get(statisticsURL, { headers })
  ).json();
  expect(afterStatistics.totals).toEqual(beforeStatistics.totals);
  await page.screenshot({
    path: info.outputPath("settings-real-persistence.png"),
  });
});

test("settings reports blocked local storage without claiming future folder settings were saved", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/settings");
  await page.locator(".controls-folder-defaults > summary").click();
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("knowledge:appearance:"))
        throw new DOMException("QA quota", "QuotaExceededError");
      original.call(this, key, value);
    };
  });
  await page
    .getByRole("button", {
      name: "Сохранить оформление будущих папок",
      exact: true,
    })
    .click();
  await expect(page.getByRole("alert")).toContainText("только в памяти");
  await expect(
    page.getByRole("status").filter({ hasText: "сохранено" }),
  ).toHaveCount(0);
});

test("view reflow animates actual cards with clear text and reduced-motion fallback", async ({
  page,
}) => {
  await seed(page);
  const moving = await page.evaluate(() => {
    document
      .querySelector<HTMLButtonElement>('button[aria-label="Список"]')!
      .click();
    return document
      .getAnimations()
      .filter(
        (a) =>
          a.effect instanceof KeyframeEffect &&
          a.effect.target instanceof Element &&
          a.effect.target.closest(".folder-grid"),
      ).length;
  });
  expect(moving).toBeGreaterThan(0);
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    /settled|complete|idle/,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Сетка", exact: true }).click();
  await expect(page.locator(".folder-grid")).toHaveAttribute(
    "data-gooey-state",
    "reduced-motion",
  );
  expect(
    await page
      .locator(".folder-card-copy")
      .evaluate((n) => getComputedStyle(n).filter),
  ).toBe("none");
});

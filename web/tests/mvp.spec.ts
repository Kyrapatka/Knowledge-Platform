import { test, expect, type Page } from "@playwright/test";
import { chooseOption } from "./atlas-select";

async function register(page: Page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  const nickname =
    `qa${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(
      0,
      16,
    );
  await page.getByLabel("Username", { exact: true }).fill(nickname);
  await page.getByLabel("Password", { exact: true }).fill("TestKnowledge2026!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  return nickname;
}
async function createFolder(page: Page, name: string, type?: string) {
  await page
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  if (type)
    await chooseOption(
      dialog.getByRole("combobox", { name: "Тип материалов", exact: true }),
      type === "Formulas" ? "formulas" : "interview_questions",
    );
  await dialog.getByLabel("Folder name").fill(name);
  await dialog
    .getByLabel("Description optional", { exact: true })
    .fill("A collection for thoughtful, everyday practice.");
  await dialog
    .getByRole("button", { name: "Create folder", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
}
async function material(
  page: Page,
  values: Record<string, string>,
  topic: string,
) {
  await page.getByRole("button", { name: "Add material", exact: true }).click();
  const dialog = page.getByRole("dialog");
  for (const [label, value] of Object.entries(values)) {
    if (label === "Detailed Answer")
      await dialog.getByText("Полный ответ", { exact: true }).click();
    await dialog
      .getByLabel(label, { exact: label !== "Detailed Answer" })
      .fill(value);
  }
  await dialog.getByLabel("Topic", { exact: true }).fill(topic);
  await chooseOption(
    dialog.getByRole("combobox", { name: "Difficulty", exact: true }),
    "easy",
  );
  if (values.Question) {
    await dialog.locator(".editor-interview-profile summary").click();
    await dialog.getByLabel("Primary concept", { exact: true }).fill("index");
    await dialog.getByLabel("Tested concepts", { exact: true }).fill("index");
    await chooseOption(
      dialog.getByRole("combobox", { name: "Status", exact: true }),
      "ready",
    );
  }
  await dialog
    .getByRole("button", { name: "Save material", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
}

test("desktop: real auth, CRUD, topic filtering, recall, persistence and statistics", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await register(page);
  await createFolder(page, "Everyday English");
  await material(
    page,
    { Foreign: "serendipity", Native: "A fortunate discovery by chance" },
    "Everyday",
  );
  await material(
    page,
    { Foreign: "resilient", Native: "Able to recover after difficulty" },
    "Work",
  );
  await chooseOption(
    page.getByRole("combobox", { name: "Filter by topic" }),
    "Everyday",
  );
  await expect(
    page.locator(".material-row").filter({ hasText: "serendipity" }),
  ).toBeVisible();
  await expect(
    page.locator(".material-row").filter({ hasText: "resilient" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Train topic", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const question = page
    .locator(".learning-front")
    .getByRole("heading", { level: 2 });
  await expect(question).toHaveAccessibleName(
    /serendipity|A fortunate discovery by chance/,
  );
  const firstQuestion = await question.innerText();
  await page.getByRole("button", { name: "Edit current material" }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Foreign", exact: true })
    .fill("serendipity (updated)");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Save material", exact: true })
    .click();
  // Save is asynchronous. Reloading before the dialog closes aborts PATCH.
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(question).toHaveAccessibleName(firstQuestion);
  await page.reload();
  await expect(question).toHaveAccessibleName(firstQuestion);
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  await expect(page.locator(".learning-back")).toContainText(
    firstQuestion === "serendipity"
      ? "A fortunate discovery by chance"
      : "serendipity",
  );
  await page.getByRole("button", { name: /Correct/ }).click();
  for (let i = 0; i < 2; i++) {
    await expect(
      page.getByRole("button", { name: "Flip to answer", exact: true }),
    ).toBeEnabled();
    await expect(question).toHaveAccessibleName(
      (i === 0) === (firstQuestion === "serendipity")
        ? "A fortunate discovery by chance"
        : "serendipity (updated)",
    );
    await page
      .getByRole("button", { name: "Flip to answer", exact: true })
      .click();
    await page.getByRole("button", { name: /Correct/ }).click();
  }
  await expect(
    page.getByRole("heading", { name: "Тренировка завершена", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("region", { name: "Итоги тренировки", exact: true })
    .getByRole("link", { name: "В библиотеку", exact: true })
    .click();
  await page.getByRole("link", { name: "Statistics", exact: true }).click();
  await expect(page.locator('[data-stat-metric="answers"] strong')).toHaveText(
    "3",
  );
  await page.screenshot({
    path: "test-results/statistics-desktop.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: /My library/ }).click();
  await createFolder(page, "Backend interviews", "Interview prep");
  await material(
    page,
    {
      Question: "What is an index?",
      "Detailed Answer": "A data structure that speeds up retrieval.",
    },
    "SQL",
  );
  await page.getByRole("link", { name: "Back to library" }).click();
  const folderGrid = page.locator(".folder-grid").filter({
    has: page.getByRole("button", { name: "Новая папка", exact: true }),
  });
  await folderGrid
    .getByRole("checkbox", { name: "Select Everyday English" })
    .check();
  await folderGrid
    .getByRole("checkbox", { name: "Select Backend interviews" })
    .check();
  await page.screenshot({
    path: "test-results/library-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("region", { name: "Folder bulk actions" })
    .getByRole("button", { name: "Train", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  const questions: string[] = [];
  for (let i = 0; i < 4; i++) {
    await expect(
      page.getByRole("button", { name: "Flip to answer", exact: true }),
    ).toBeEnabled();
    questions.push(await question.innerText());
    await page
      .getByRole("button", { name: "Flip to answer", exact: true })
      .click();
    await page.screenshot({
      path: `test-results/training-desktop-${i}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: /Correct/ }).click();
  }
  expect(questions.join(" ")).toContain("resilient");
  expect(questions.join(" ")).toContain("What is an index?");
  await expect(
    page.getByRole("heading", { name: "Тренировка завершена", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("mobile: formula exercise, no layout overflow, login survives reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page);
  await createFolder(page, "Physics essentials", "Formulas");
  await material(
    page,
    { Name: "Average speed", Formula: "v = \\frac{d}{t}" },
    "Motion",
  );
  await page
    .locator(".material-row")
    .filter({ hasText: "Average speed" })
    .locator(".material-row-open")
    .click();
  await page
    .getByTestId("material-preview")
    .getByRole("button", { name: "Открыть", exact: true })
    .click();
  await page.getByRole("button", { name: "Add exercise", exact: true }).click();
  await page
    .getByLabel("Problem", { exact: true })
    .fill("A car travels 100 km in 2 hours. Find its average speed.");
  await page.getByLabel("Answer", { exact: true }).fill("50 km/h");
  await page
    .getByLabel("Solution", { exact: true })
    .fill("Distance divided by time: 100 / 2 = 50 km/h.");
  await page
    .getByRole("button", { name: "Save exercise", exact: true })
    .click();
  await expect(page.locator(".exercise-item")).toContainText("A car travels");
  await page
    .getByRole("dialog", { name: "Material details", exact: true })
    .getByRole("button", { name: "Close dialog" })
    .click();
  await page
    .getByRole("dialog", { name: "Предпросмотр материала", exact: true })
    .getByRole("button", { name: "Close dialog" })
    .click();
  await page.screenshot({
    path: "test-results/folder-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Train folder", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start training", exact: true })
    .click();
  await expect(page.locator(".learning-front")).toContainText("A car travels");
  await page
    .getByRole("button", { name: "Flip to answer", exact: true })
    .click();
  await expect(page.locator(".learning-back")).toContainText("50 km/h");
  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(noOverflow).toBeTruthy();
  await page.screenshot({
    path: "test-results/training-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: /Correct/ }).click();
  await expect(
    page.getByRole("heading", { name: "Тренировка завершена", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Тренировка завершена", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Sign in/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("settings: change tracks, reuse plans and keep the displayed progress context", async ({
  page,
}) => {
  await register(page);
  await createFolder(page, "Interview practice", "Interview prep");
  for (const [algorithm, days] of [
    ["interview_long_term", "150"],
    ["interview_cram", "5"],
    ["interview_long_term", "120"],
  ]) {
    await page.getByLabel("Настройки папки", { exact: true }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await chooseOption(
      dialog.getByRole("combobox", { name: "Learning algorithm" }),
      algorithm,
    );
    await dialog
      .getByRole("spinbutton", { name: "Learning horizon · days" })
      .fill(days);
    await dialog
      .getByRole("button", { name: "Save settings", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Progress plan" }),
    ).toContainText(algorithm === "interview_cram" ? "CRAM" : "Long-term");
  }
  await expect(
    page
      .locator(".atlas-select")
      .filter({ has: page.getByRole("combobox", { name: "Progress plan" }) })
      .locator("select option"),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Open profile" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign out", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

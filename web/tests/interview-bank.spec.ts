import { test, expect } from "@playwright/test";
import { chooseOption } from "./atlas-select";

test("real question bank: import, metadata routes, undo, resume, drafts and folder deletion", async ({
  page,
}) => {
  test.setTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await page
    .getByLabel("Username", { exact: true })
    .fill(`bank${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("TestKnowledge2026!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Mock interview", exact: true }).click();
  await page
    .getByRole("button", { name: "Import question bank", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await expect(modal).toContainText("368 questions");
  const imported = page.waitForResponse(
    (r) =>
      r.url().endsWith("/interview/seed/import") &&
      r.request().method() === "POST",
    { timeout: 90000 },
  );
  await modal.getByRole("button", { name: "Import selected subjects" }).click();
  const importResponse = await imported;
  expect(importResponse.ok()).toBeTruthy();
  expect((await importResponse.json()).created).toBe(368);
  await expect(modal).not.toBeVisible();
  await page
    .getByRole("button", { name: "Choose folders manually", exact: true })
    .click();
  await page.getByRole("checkbox", { name: /^Interview \/ Go/ }).check();
  await chooseOption(
    page.getByRole("combobox", { name: "Interview profile", exact: true }),
    "go_core",
  );
  await chooseOption(
    page.getByRole("combobox", { name: "Interview level", exact: true }),
    "3",
  );
  await page.getByText("Дополнительные настройки", { exact: true }).click();
  await page.getByRole("checkbox", { name: /Bank testing mode/ }).check();
  const started = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/mock-interviews") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start Mock", exact: true }).click();
  const first = await (await started).json();
  expect(first.current.interview_graph.review_credit).toBe(false);
  expect(first.current.progress_version).toBe(0);
  expect(first.graph.state.config.profile).toBe("go_core");
  await expect(page.locator(".interview-question")).toBeVisible();
  await expect(page.locator("textarea")).toHaveCount(0);
  await expect(
    page.getByText("Практика не меняет SRS.", { exact: false }).first(),
  ).toBeVisible();
  const difficulty = page.getByRole("combobox", {
    name: "Сложность материала",
    exact: true,
  });
  await expect(difficulty).toBeEnabled();
  const targetDifficulty = (await difficulty.innerText()).includes("Сложная")
    ? "easy"
    : "hard";
  const changedDifficulty = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" &&
      r.url().includes(`/materials/${first.current.material_id}`),
  );
  await chooseOption(difficulty, targetDifficulty);
  const difficultyResponse = await changedDifficulty;
  expect(difficultyResponse.status()).toBe(200);
  expect((await difficultyResponse.json()).difficulty).toBe(targetDifficulty);
  await expect(
    page.getByRole("status").filter({ hasText: "Сохранено" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reveal Answer", exact: true })
    .click();
  await expect(page.locator(".learning-back h3")).toHaveText("Short Answer");
  await page.getByRole("button", { name: "Полный ответ", exact: true }).click();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await expect(page.locator(".learning-back .answer-content")).not.toHaveText(
    "Short Answer.",
  );
  await expect(
    page.getByRole("region", { name: "Полный ответ", exact: true }),
  ).toContainText(".");
  await expect(
    page.getByRole("region", { name: "Source", exact: true }),
  ).toContainText(".");
  await page.screenshot({
    path: "test-results/interview-bank-desktop.png",
    fullPage: true,
  });
  async function act(label: string, action: string) {
    const request = page.waitForRequest(
      (r) => r.url().endsWith("/actions") && r.method() === "POST",
    );
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/actions") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: label, exact: true }).click();
    const body = (await request).postDataJSON();
    expect(body.action).toBe(action);
    expect(body).not.toHaveProperty("answer_text");
    expect(body).not.toHaveProperty("answer_language");
    const result = await response;
    expect(result.ok()).toBeTruthy();
    return (await result.json()).session;
  }
  let view = await act("Correct", "correct");
  expect(view.current.material_id).not.toBe(first.current.material_id);
  expect(
    view.graph.selection.detected_concepts.every((c: { source: string }) =>
      ["answer", "hook"].includes(c.source),
    ),
  ).toBeTruthy();
  view = await act("Wrong", "wrong");
  const beforeSwitch = view;
  view = await act("Next Root", "next_route");
  expect(view.summary.correct).toBe(beforeSwitch.summary.correct);
  expect(view.summary.wrong).toBe(beforeSwitch.summary.wrong);
  const undo = page.waitForResponse((r) => r.url().endsWith("/undo"));
  await page.getByRole("button", { name: /Undo last action/ }).click();
  view = await (await undo).json();
  expect(view.current.material_id).toBe(beforeSwitch.current.material_id);
  expect(view.graph.state.asked_material_ids).toEqual(
    beforeSwitch.graph.state.asked_material_ids,
  );
  const question = view.current.question[0].value;
  await page.reload();
  await expect(page.locator(".learning-front h2")).toHaveAccessibleName(
    question,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Correct", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "test-results/interview-bank-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "End interview", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Подтвердить завершение", exact: true })
    .click();
  await expect(page.locator(".summary-card")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .getByRole("button", { name: "Новое занятие", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Choose folders manually", exact: true })
    .click();
  await page.getByText("Поиск и выбор по секциям", { exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Select section Без секции", exact: true })
    .check();
  await page.getByText("Дополнительные настройки", { exact: true }).click();
  await page.getByRole("checkbox", { name: /Bank testing mode/ }).check();
  const allStarted = page.waitForResponse(
    (r) =>
      r.url().endsWith("/training/mock-interviews") &&
      r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start Mock", exact: true }).click();
  const allResult = await allStarted;
  expect(allResult.status()).toBe(200);
  expect((await allResult.json()).session.selection).toHaveLength(15);
  await page
    .getByRole("button", { name: "End interview", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Подтвердить завершение", exact: true })
    .click();
  await expect(page.locator(".summary-card")).toBeVisible();
  await page.getByRole("link", { name: "В библиотеку", exact: true }).click();
  await page.getByRole("link", { name: "Interview / Go", exact: true }).click();
  const deletion = page.waitForResponse(
    (r) => r.request().method() === "DELETE" && r.url().includes("/folders/"),
  );
  await page.getByLabel("Настройки папки", { exact: true }).click();
  await page
    .getByRole("button", { name: "Delete folder", exact: true })
    .click();
  await expect(modal).toContainText("130 materials");
  await modal
    .getByRole("button", { name: "Delete folder", exact: true })
    .click();
  expect((await deletion).status()).toBe(204);
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Interview / Go", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Interview / Go", exact: true }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

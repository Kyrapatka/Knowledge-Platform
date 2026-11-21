import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test.use({ video: "on" });
test("frontend rollback keeps existing server data and restores new bundle", async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    !process.env.ATLAS_ROLLBACK_URL,
    "Requires isolated previous-frontend Go server; no production rollback is attempted.",
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  const login = await page.evaluate(async () => {
    const r = await fetch("/api/v1/auth/browser/register", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: `rb${Date.now().toString(36)}`,
        password: "RollbackQA2026!",
      }),
    });
    if (!r.ok) throw Error(`register ${r.status}`);
    return r.json();
  });
  const headers = { Authorization: `Bearer ${login.access_token}` };
  const created = await page.request.post("/api/v1/folders", {
    headers,
    data: {
      title: "Preserved during UI rollback",
      template_key: "english_words",
    },
  });
  expect(created.status()).toBe(201);
  const folder = await created.json();
  const material = await page.request.post(
    `/api/v1/folders/${folder.id}/materials`,
    {
      headers,
      data: {
        values: { foreign: "rollback", native: "без потери данных" },
        metadata: { topic: "QA" },
        difficulty: "easy",
      },
    },
  );
  expect(material.status()).toBe(201);
  const item = await material.json();
  const session = await page.request.post("/api/v1/training/combined", {
    headers,
    data: { sources: [{ folder_id: folder.id }] },
  });
  expect(session.status()).toBe(200);
  const started = await session.json();
  const card = started.current.presentation;
  const action = await page.request.post(
    `/api/v1/training/sessions/${started.current.session_id}/actions`,
    {
      headers,
      data: {
        command_id: randomUUID(),
        presentation_id: card.id,
        expected_version: card.progress_version,
        action: "correct",
      },
    },
  );
  expect(action.status()).toBe(200);
  const saved = {
    sources: [{ folder_id: folder.id }],
    session_ids: started.sessions.map(
      (s: { session: { id: string } }) => s.session.id,
    ),
  };
  const currentResponse = await page.request.post(
    "/api/v1/training/combined/current",
    { headers, data: { session_ids: saved.session_ids } },
  );
  expect(currentResponse.status()).toBe(200);
  const authoritative = await currentResponse.json();
  await page.goto(new URL("/", process.env.ATLAS_ROLLBACK_URL).href);
  await expect(page.locator(".library-overview")).toBeVisible();
  await expect(
    page.getByRole("link", { name: folder.title, exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("previous-frontend.png"),
    fullPage: true,
  });
  const oldRead = await page.request.get(
    new URL(
      `/api/v1/folders/${folder.id}/materials/${item.id}`,
      process.env.ATLAS_ROLLBACK_URL,
    ).href,
    { headers },
  );
  expect(oldRead.status()).toBe(200);
  expect((await oldRead.json()).values.native).toBe("без потери данных");
  await page.evaluate(
    ({ id, saved }) =>
      localStorage.setItem(`knowledge:training:${id}`, JSON.stringify(saved)),
    { id: login.user.id, saved },
  );
  await page.goto(new URL("/train", process.env.ATLAS_ROLLBACK_URL).href);
  if (authoritative.current)
    await expect(page.locator(".lead-question")).toContainText(
      authoritative.current.presentation.question[0].value,
    );
  else await expect(page.locator(".all-done")).toBeVisible();
  expect(
    (
      await page.request.get(
        new URL("/live", process.env.ATLAS_ROLLBACK_URL).href,
      )
    ).status(),
  ).toBe(200);
  await page.goto(new URL("/", baseURL).href);
  await expect(page.locator(".library-overview")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: folder.title, exact: true }),
  ).toBeVisible();
  const restored = await page.request.get(
    `/api/v1/folders/${folder.id}/materials/${item.id}`,
    { headers },
  );
  expect(restored.status()).toBe(200);
  expect((await restored.json()).values).toEqual((await oldRead.json()).values);
  await page.evaluate(
    ({ id, saved }) =>
      localStorage.setItem(`knowledge:training:${id}`, JSON.stringify(saved)),
    { id: login.user.id, saved },
  );
  await page.goto(new URL("/train", baseURL).href);
  if (authoritative.current)
    await expect(page.locator(".learning-front h2")).toHaveAccessibleName(
      authoritative.current.presentation.question[0].value,
    );
  else
    await expect(
      page.getByRole("region", { name: "Итоги тренировки", exact: true }),
    ).toBeVisible();
  const afterRollback = await page.request.post(
    "/api/v1/training/combined/current",
    { headers, data: { session_ids: saved.session_ids } },
  );
  expect(afterRollback.status()).toBe(200);
  expect((await afterRollback.json()).summary).toEqual(authoritative.summary);
  await page.screenshot({
    path: info.outputPath("current-frontend-restored.png"),
    fullPage: true,
  });
});

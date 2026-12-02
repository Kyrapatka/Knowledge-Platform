import { expect, test } from "@playwright/test";

test.skip(
  process.env.AUTH_RECOVERY_CODES_ENABLED !== "true",
  "Requires an isolated test server with password recovery enabled.",
);

test("issue recovery codes, use one on mobile, and end prior sessions", async ({
  page,
  browser,
  baseURL,
}) => {
  const nickname = `rc${Date.now().toString(36)}`;
  const original = "Synthetic browser recovery original";
  const replacement = "Synthetic browser recovery replacement e\u0301";
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await page.getByLabel("Username", { exact: true }).fill(nickname);
  await page.getByLabel("Password", { exact: true }).fill(original);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Общие", exact: true }).click();
  const controls = page.getByRole("button", {
    name: "Коды восстановления",
    exact: true,
  });
  const modal = page.getByRole("dialog", { name: "Коды восстановления" });
  const issue = async () => {
    await controls.click();
    await expect(modal.getByLabel("Одноразовые коды")).toHaveCount(0);
    await modal.getByLabel("Текущий пароль").fill(original);
    const reply = page.waitForResponse((response) =>
      response.url().endsWith("/auth/browser/recovery-codes"),
    );
    await modal.getByRole("button", { name: "Создать коды" }).click();
    const issued = await reply;
    expect(issued.status()).toBe(201);
    expect(issued.headers()["cache-control"]).toContain("no-store");
    const values = (
      await modal.getByLabel("Одноразовые коды").inputValue()
    ).split("\n");
    expect(new Set(values).size).toBe(8);
    await modal.getByRole("button", { name: "Готово", exact: true }).click();
    await expect(modal).toHaveCount(0);
    return values;
  };
  const discarded = await issue();
  const current = await issue();

  const recovery = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  try {
    const phone = await recovery.newPage();
    await phone.goto("/");
    const open = () =>
      phone.getByRole("button", { name: "Use a recovery code" }).click();
    await open();
    const submit = async (value: string) => {
      await phone.getByLabel("Recovery code", { exact: true }).fill(value);
      await phone.getByLabel("New password", { exact: true }).fill(replacement);
      await phone
        .getByLabel("Confirm new password", { exact: true })
        .fill(replacement);
      const reply = phone.waitForResponse((response) =>
        response.url().endsWith("/auth/browser/password-reset"),
      );
      await phone
        .getByRole("button", { name: "Change password", exact: true })
        .click();
      return await reply;
    };
    expect((await submit(discarded[0])).status()).toBe(401);
    await expect(
      phone.getByText(
        "This recovery code is invalid or has already been used.",
      ),
    ).toBeVisible();
    expect((await submit(current[0])).status()).toBe(204);
    await expect(phone.getByRole("status")).toHaveText(
      "Password changed. Sign in with your new password.",
    );

    await page.reload();
    await expect(
      page.getByRole("button", { name: "Sign in", exact: true }),
    ).toBeVisible();

    await open();
    expect((await submit(current[0])).status()).toBe(401);
    await phone
      .getByRole("button", { name: "Back to sign in", exact: true })
      .click();
    await phone.getByLabel("Username", { exact: true }).fill(nickname);
    await phone
      .getByLabel("Password", { exact: true })
      .fill(replacement.normalize("NFC"));
    await phone.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(
      phone.getByRole("heading", { name: "My library." }),
    ).toBeVisible();
  } finally {
    await recovery.close();
  }
});

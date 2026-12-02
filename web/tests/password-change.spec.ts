import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test.skip(
  process.env.AUTH_PASSWORD_CHANGE_ENABLED !== "true" ||
    !process.env.ATLAS_SMOKE_MANAGED_URL,
  "Requires the isolated cookie-mode Browser Harness with password change enabled.",
);

function seedLegacyAccount(nickname: string) {
  const dsn = process.env.DATABASE_URL || "";
  const match =
    /^host='127\.0\.0\.1' port=([1-9]\d{0,4}) user='atlas_smoke' password='([a-f0-9]{32})' dbname='(atlas_qa_[a-f0-9]{32})' sslmode=disable$/.exec(
      dsn,
    );
  if (!match || !/^[a-z0-9]{3,16}$/.test(nickname)) {
    throw new Error("Legacy fixtures require the disposable Atlas database.");
  }
  const [, port, password, database] = match;
  const id = randomUUID();
  // Argon2id for the deliberately weak synthetic fixture password.
  const phc =
    "$argon2id$v=19$m=65536,t=3,p=1$c3ludGhldGljLXBzcWwtMQ$H4rVOgP543kepJOOcP667Arv1D3u06rhsIK4y+6YIgE";
  const sql = `BEGIN;
    INSERT INTO users (id,nickname,nickname_normalized,password_hash)
    VALUES ('${id}','${nickname}','${nickname}','${phc}');
    INSERT INTO resource_owner_guards(owner_id) VALUES ('${id}');
    COMMIT;`;
  const pg =
    process.env.ATLAS_SMOKE_PG_BIN || "C:/Program Files/PostgreSQL/17/bin";
  const result = spawnSync(
    join(pg, "psql.exe"),
    [
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "atlas_smoke",
      "-h",
      "127.0.0.1",
      "-p",
      port,
      "-d",
      database,
    ],
    {
      env: { ...process.env, PGPASSWORD: password },
      input: sql,
      stdio: ["pipe", "ignore", "ignore"],
    },
  );
  if (result.status !== 0)
    throw new Error("Could not seed the isolated legacy account.");
}

test("warn about a weak legacy password and sign in after changing it", async ({
  page,
  context,
}) => {
  const nickname = `pc${Date.now().toString(36)}`;
  const previous = "legacy-short";
  const replacement = "Synthetic browser change e\u0301";
  seedLegacyAccount(nickname);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const enter = async (value: string, browserPage = page) => {
    await browserPage.getByLabel("Username", { exact: true }).fill(nickname);
    await browserPage.getByLabel("Password", { exact: true }).fill(value);
    await browserPage
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
  };
  await enter(previous);
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  const notice = page.getByRole("complementary", {
    name: "Безопасность аккаунта",
  });
  await expect(notice).toBeVisible();
  const peer = await context.newPage();
  await peer.goto("/");
  await expect(
    peer.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await notice.getByRole("link", { name: "Сменить пароль" }).click();
  await page
    .getByRole("button", { name: "Сменить пароль", exact: true })
    .click();
  const modal = page.getByRole("dialog", { name: "Смена пароля" });
  const submit = async (oldPassword: string) => {
    await modal.getByLabel("Текущий пароль", { exact: true }).fill(oldPassword);
    await modal.getByLabel("Новый пароль", { exact: true }).fill(replacement);
    await modal
      .getByLabel("Повторите новый пароль", { exact: true })
      .fill(replacement);
    const changed = page.waitForResponse((response) =>
      response.url().endsWith("/auth/browser/password-change"),
    );
    await modal.getByRole("button", { name: "Сохранить новый пароль" }).click();
    return await changed;
  };
  expect((await submit("incorrect-fixture-password")).status()).toBe(401);
  await expect(
    modal.getByText("The username or password is incorrect."),
  ).toBeVisible();
  expect((await submit(previous)).status()).toBe(204);
  await expect(page.getByRole("status")).toHaveText(
    "Password changed. Sign in with your new password.",
  );
  await peer.reload();
  await expect(
    peer.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();

  await enter(replacement.normalize("NFC"), peer);
  await expect(
    page.getByRole("heading", { name: "Настройки", exact: true }),
  ).toBeVisible();
  await expect(
    peer.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await expect(
    peer.getByRole("complementary", { name: "Безопасность аккаунта" }),
  ).toHaveCount(0);
  await peer.goto("/settings?section=account");
  await peer.getByRole("button", { name: "Выйти на всех устройствах" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
});

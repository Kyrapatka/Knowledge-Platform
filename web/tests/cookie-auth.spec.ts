import { expect, test } from "@playwright/test";

test.skip(
  process.env.AUTH_TRANSPORT !== "cookie-local" &&
    process.env.AUTH_TRANSPORT !== "cookie",
  "Requires a cookie-mode Atlas test server.",
);

test("cookie auth restores two tabs, rotates once, and signs out both", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  let bearerRequests = 0;
  let refreshRequests = 0;
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/v1/")) return;
    if (request.headers().authorization) bearerRequests++;
    if (
      request.method() === "POST" &&
      url.pathname.endsWith("/browser/refresh")
    )
      refreshRequests++;
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  await page
    .getByLabel("Username", { exact: true })
    .fill(`qa${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("TestKnowledge2026!");
  const signup = page.waitForResponse((response) =>
    response.url().endsWith("/auth/browser/register"),
  );
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  const registered = await signup;
  expect(registered.status()).toBe(201);
  const signupBody = await registered.json();
  expect(Object.keys(signupBody).sort()).toEqual(["expires_at", "user"]);
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();

  const prefix =
    process.env.AUTH_TRANSPORT === "cookie-local" ? "kp_local_" : "__Host-kp_";
  const access = (await context.cookies()).find(
    (entry) => entry.name === prefix + "access",
  );
  expect(
    Boolean(
      access?.httpOnly && access.path === "/" && access.sameSite === "Lax",
    ),
  ).toBe(true);
  const leaked = await page.evaluate((value) => {
    const content = JSON.stringify({ ...localStorage, ...sessionStorage });
    return content.includes(value) || document.cookie.includes(value);
  }, access!.value);
  expect(leaked).toBe(false);

  const peer = await context.newPage();
  await peer.goto("/");
  await expect(
    peer.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  expect(refreshRequests).toBe(0);
  await context.clearCookies({ name: prefix + "access" });
  await Promise.all([page.reload(), peer.reload()]);
  for (const tab of [page, peer]) {
    await expect(
      tab.getByRole("heading", { name: "My library." }),
    ).toBeVisible();
  }
  expect(refreshRequests).toBe(1);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Общие", exact: true }).click();
  await page
    .getByRole("button", { name: "Выйти на всех устройствах", exact: true })
    .click();
  for (const tab of [page, peer]) {
    await expect(
      tab.getByRole("button", { name: "Sign in", exact: true }),
    ).toBeVisible();
  }
  await peer.reload();
  await expect(
    peer.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  const cookies = await context.cookies();
  expect(
    cookies.some(
      (entry) =>
        entry.name === prefix + "access" || entry.name === prefix + "refresh",
    ),
  ).toBe(false);
  expect(bearerRequests).toBe(0);
});

test("registration applies the NFC password policy and preserves sign-in", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create an account", exact: true })
    .click();
  const nickname = `nf${Date.now().toString(36)}`;
  const username = page.getByLabel("Username", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  await username.fill(nickname);
  const register = async (value: string) => {
    await password.fill(value);
    const reply = page.waitForResponse((response) =>
      response.url().endsWith("/auth/browser/register"),
    );
    await page
      .getByRole("button", { name: "Create account", exact: true })
      .click();
    return await reply;
  };
  const short = await register("e\u0301".repeat(14));
  expect(short.status()).toBe(400);
  expect((await short.json()).error).toBe("invalid_password");
  await expect(
    page.getByText("Please use a password between 15 and 128 characters."),
  ).toBeVisible();
  const blocked = await register("A".repeat(15));
  expect(blocked.status()).toBe(400);
  expect((await blocked.json()).error).toBe("password_blocklisted");
  await expect(
    page.getByText("Choose a different password.", { exact: false }),
  ).toBeVisible();

  const original = "e\u0301🌊".repeat(64);
  const accepted = await register(original);
  expect(accepted.status()).toBe(201);
  const { user } = await accepted.json();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();

  await context.clearCookies();
  await page.reload();
  await username.fill(nickname);
  await password.fill(original.normalize("NFC"));
  const login = page.waitForResponse((response) =>
    response.url().endsWith("/auth/browser/login"),
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const opened = await login;
  expect(opened.status()).toBe(200);
  expect((await opened.json()).user.id).toBe(user.id);
  await expect(
    page.getByRole("heading", { name: "My library." }),
  ).toBeVisible();
});

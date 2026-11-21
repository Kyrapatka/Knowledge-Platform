import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "semantics-final-1";
const out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const origin = "http://127.0.0.1:8089";
const browser = await chromium.launch({ channel: "msedge" });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "no-preference",
});
const results = [],
  errors = [];
let completed = false;
try {
  const login = await context.request.post(
    `${origin}/api/v1/auth/browser/login`,
    {
      headers: { Origin: origin },
      data: { nickname: account.nickname, password: account.password },
    },
  );
  expect(login.status()).toBe(200);
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await expect(page.locator(".folder-card")).toHaveCount(4);
  await page
    .getByRole("checkbox", { name: "Select Go Backend", exact: true })
    .check();
  await page.evaluate(() => {
    window.__decorativeSemantics = [];
    const inspect = (el) => {
      for (const node of [
        el,
        ...el.querySelectorAll(".gooey-surface-layer,[data-motion-ghost]"),
      ]) {
        if (node.matches(".gooey-surface-layer,[data-motion-ghost]"))
          window.__decorativeSemantics.push({
            tag: node.tagName,
            hidden: node.getAttribute("aria-hidden"),
          });
      }
    };
    window.__semanticObserver = new MutationObserver((list) =>
      list.forEach((m) =>
        m.addedNodes.forEach((n) => {
          if (n instanceof Element) inspect(n);
        }),
      ),
    );
    window.__semanticObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  });
  await page.getByRole("button", { name: "Список", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Select Go Backend", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Сетка", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Select Go Backend", exact: true }),
  ).toBeChecked();
  const decorative = await page.evaluate(() => {
    window.__semanticObserver.disconnect();
    return window.__decorativeSemantics;
  });
  expect(
    decorative.filter((n) => n.tag.toLowerCase() === "svg").length,
  ).toBeGreaterThan(0);
  expect(decorative.every((n) => n.hidden === "true")).toBe(true);
  const cdp = await context.newCDPSession(page);
  const tree = await cdp.send("Accessibility.getFullAXTree");
  const checked = tree.nodes.filter(
    (n) =>
      !n.ignored &&
      n.role?.value === "checkbox" &&
      n.name?.value === "Select Go Backend",
  );
  expect(checked).toHaveLength(1);
  expect(
    checked[0].properties.find((p) => p.name === "checked").value.value,
  ).toBe("true");
  const folderLinks = tree.nodes.filter(
    (n) =>
      !n.ignored &&
      n.role?.value === "link" &&
      /^Go Backend/.test(String(n.name?.value || "")),
  );
  expect(folderLinks).toHaveLength(1);
  results.push({
    scenario:
      "selection and unique accessible folder link survive reflow; actual decorative layer hidden",
    decorative,
    checked: true,
    accessibleLinks: folderLinks.length,
    passed: true,
  });
  await page.goto(`${origin}/statistics`);
  const period = page.getByRole("group", {
    name: "Период статистики",
    exact: true,
  });
  const response = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/statistics" &&
      new URL(r.url()).searchParams.get("days") === "7",
  );
  await period.getByRole("button", { name: "7 дней", exact: true }).click();
  expect((await response).status()).toBe(200);
  const history = page.getByRole("group", {
    name: "Масштаб истории",
    exact: true,
  });
  await history.getByRole("button", { name: "Недели", exact: true }).click();
  const tabs = page.getByRole("group", {
    name: "Раздел статистики",
    exact: true,
  });
  for (const name of ["Направления", "История", "Обзор"]) {
    await tabs.getByRole("button", { name, exact: true }).click();
    await expect(
      period.getByRole("button", { name: "7 дней", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      history.getByRole("button", { name: "Недели", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  }
  results.push({
    scenario:
      "real seven-day filter and weekly history mode retained across all statistics tabs",
    passed: true,
  });
  expect(errors).toEqual([]);
  completed = true;
} finally {
  await context.close();
  await browser.close();
  await fs.writeFile(
    path.join(out, "summary.json"),
    JSON.stringify({ phase, completed, results, errors }, null, 2),
  );
}
console.log(
  JSON.stringify({ phase, completed, states: results.length, errors }),
);

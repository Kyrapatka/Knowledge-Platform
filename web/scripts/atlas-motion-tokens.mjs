import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const phase = process.argv[2] || "motion-tokens-red-1",
  out = path.resolve("docs/atlas-migration/visual-evidence", phase);
await fs.mkdir(out, { recursive: true });
const account = JSON.parse(
  await fs.readFile("tmp/fidelity/account.json", "utf8"),
);
const browser = await chromium.launch({ channel: "msedge" }),
  rows = [];
try {
  for (const profile of ["balanced", "minimal", "expressive", "reduced"])
    for (const app of ["donor", "production"]) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        colorScheme: "dark",
        reducedMotion: profile === "reduced" ? "reduce" : "no-preference",
      });
      try {
        await context.addInitScript(
          ({ profile, app, id }) =>
            localStorage.setItem(
              app === "donor"
                ? "atlas-preferences-v2"
                : `knowledge:appearance:v1:${id}`,
              JSON.stringify({
                themePreset: "graphite",
                appearanceMode: "dark",
                fontFamily: "inter",
                motionMode: profile === "reduced" ? "balanced" : profile,
                density: "normal",
              }),
            ),
          { profile, app, id: account.userId },
        );
        const page = await context.newPage();
        await page.goto(
          app === "donor"
            ? "http://127.0.0.1:4174/?scenario=normal#library"
            : "http://127.0.0.1:8089/",
        );
        if (app === "production") {
          await page
            .getByLabel("Username", { exact: true })
            .fill(account.nickname);
          await page
            .getByLabel("Password", { exact: true })
            .fill(account.password);
          await page
            .getByRole("button", { name: "Sign in", exact: true })
            .click();
        }
        await page.locator(".folder-grid").waitFor();
        const tokens = await page.evaluate(() => {
          const style = getComputedStyle(document.documentElement);
          return {
            mode: document.documentElement.dataset.motion,
            values: Object.fromEntries(
              [...style]
                .filter((k) => k.startsWith("--motion-"))
                .sort()
                .map((k) => [k, style.getPropertyValue(k).trim()]),
            ),
          };
        });
        expect(tokens.mode).toBe(profile === "reduced" ? "balanced" : profile);
        rows.push({ app, profile, ...tokens });
      } finally {
        await context.close();
      }
    }
} finally {
  await browser.close();
  await fs.writeFile(
    path.join(out, "tokens.json"),
    JSON.stringify(rows, null, 2),
  );
}
const canonical = (value) => {
  if (value == null) return null;
  const t = value.trim();
  if (/^[\d.]+m?s$/.test(t))
    return String(parseFloat(t) * (t.endsWith("ms") ? 1 : 1000)) + "ms";
  return t.replace(/\s+/g, "");
};
const differences = [];
for (const profile of ["balanced", "minimal", "expressive", "reduced"]) {
  const a = rows.find((r) => r.app === "donor" && r.profile === profile),
    b = rows.find((r) => r.app === "production" && r.profile === profile);
  for (const [token, value] of Object.entries(a.values))
    if (canonical(b.values[token]) !== canonical(value))
      differences.push({
        profile,
        token,
        donor: value,
        production: b.values[token] ?? null,
      });
}
await fs.writeFile(
  path.join(out, "differences.json"),
  JSON.stringify(differences, null, 2),
);
console.log(JSON.stringify({ phase, differences }));
expect(differences).toEqual([]);

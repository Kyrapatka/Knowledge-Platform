import fs from "node:fs/promises";
import postcss from "postcss";
import { chromium } from "@playwright/test";
import prettier from "prettier";
const roots = [];
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
await page.goto("http://127.0.0.1:4174/?scenario=normal#library");
await page.locator(".folder-grid").waitFor();
const cascade = await page
  .locator("style[data-vite-dev-id]")
  .evaluateAll((nodes) =>
    nodes.map((n) => ({
      file: n.getAttribute("data-vite-dev-id"),
      css: n.textContent,
    })),
  );
await browser.close();
if (!cascade.length)
  throw Error(
    "Expected actual Vite donor styles; refusing guessed cascade order.",
  );
await fs.writeFile("tmp/fidelity/donor-cascade.json", JSON.stringify(cascade));
for (const { file, css } of cascade) {
  const tree = postcss.parse(css);
  tree.walkRules((rule) => {
    if (rule.parent.type === "atrule" && /keyframes/.test(rule.parent.name))
      return;
    const selectors = rule.selectors.filter(
      (s) =>
        /\.(?:settings-[\w-]+|theme-[\w-]+|palette-thumbnail|curated-themes|font-choices|font-sample|saturation-[\w-]+|range-[\w-]+|swatch(?:es)?\b|controls-folder-defaults|statistics-[\w-]+|metric-[\w-]+|period-[\w-]+|all-time|chart(?:\b|-[\w-]+)|section-title|two-columns|direction-row|history-event|home-v1|hp-[\w-]+|motion-selection\b|interview-[\w-]+|config-panel|plan-row|counter|session-stats|presets\b|preset-row|inline-field|summary-[\w-]+|large-icon|editorial-reveal|focus-[\w-]+|training-[\w-]+|audio-[\w-]+|learning-[\w-]+|rating-row|question-card|question-caption|difficulty\b|combobox-[\w-]+|search-clear|detail-heading|chevron-morph|arrow-(?:shaft|head)|section-mark|supplement[\w-]*|worm-[\w-]+|text-center|breadcrumbs|practice-welcome)/.test(
          s,
        ) ||
        /(?:^|[\s,>])dialog\b/.test(s) ||
        /(?:^|\s)input\[type=["']?range["']?\]/.test(s) ||
        /^(?:dialog|details|summary|fieldset|legend|h[1234]|p|small|label|input|textarea|select)(?:\b|:)|\.(selected-file|import-[\w-]+|source-input|upload-label|destination|steps\b|success-text|warning-text|carousel-[\w-]+|appearance-[\w-]+|standards-[\w-]+|check\b|layer-(?:head|body|foot)|editor-form|panel\b|badge\b|answer-content|hint\b|field-error|folder-[\w-]+|section-chip|library-tabs|toolbar|muted\b|form-grid|selection-clear-slot|page-header|inline-actions|segmented|atlas-checkbox|search-control|search-field|search-icon|btn\b|icon-btn\b|add-folder|recent-material|material-[\w-]+|library-(?:folder-header|content|workspace|return-link)|type-icon|preview-[\w-]+)/.test(
          s,
        ),
    );
    if (!selectors.length) {
      rule.remove();
      return;
    }
    const adapted = selectors.flatMap((s) =>
      /\.config-panel\s*>/.test(s)
        ? [
            s,
            s.replace(
              /\.config-panel\s*>\s*/g,
              ".config-panel > :where(.fidelity-interview-fields) > ",
            ),
          ]
        : [s],
    );
    rule.selectors = adapted.map((s) => {
      s = s.replace(/\.folder-card\b/g, ".fidelity-folder-surface");
      // The production problem may contain Markdown/KaTeX block content. Give
      // its valid div[role=heading] the donor h2 rules with identical specificity.
      s = s.replace(
        /(^|[\s>+~,(])h2(?=[\s>+~,.#[:)]|$)/g,
        "$1:is(h2,div:where(.focus-question-rich))",
      );
      // Restrict the subject without changing donor specificity or ancestors.
      const scope = ":where(.atlas-library-fidelity,.atlas-library-fidelity *)";
      const pseudo = s.match(
        /(::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-letter|first-line))$/,
      );
      return pseudo
        ? s.slice(0, -pseudo[0].length) + scope + pseudo[0]
        : s + scope;
    });
  });
  tree.walkAtRules((rule) => {
    if (rule.name === "import" || rule.name === "font-face") rule.remove();
    else if (rule.nodes && !rule.nodes.length) rule.remove();
  });
  tree.walkComments((c) => c.remove());
  roots.push(
    `/* ${file}: actual donor rules, scoped to the production library adapter. */\n${tree.toString()}`,
  );
}
const result = postcss.parse(roots.join("\n"));
const names = new Set();
result.walkAtRules((r) => {
  if (/keyframes/.test(r.name)) names.add(r.params);
});
const used = new Set();
result.walkDecls(/^animation/, (d) => {
  for (const n of names) {
    if (d.value.split(/[\s,]+/).includes(n)) {
      used.add(n);
      d.value = d.value.replaceAll(n, "atlas-fidelity-" + n);
    }
  }
});
result.walkAtRules((r) => {
  if (/keyframes/.test(r.name)) {
    if (!used.has(r.params)) r.remove();
    else {
      r.params = "atlas-fidelity-" + r.params;
    }
  }
});
await fs.writeFile(
  "web/src/atlas/library-donor.css",
  await prettier.format(result.toString(), { parser: "css" }),
);

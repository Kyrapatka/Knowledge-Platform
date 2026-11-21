import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import assert from "node:assert/strict";
const root = path.resolve(import.meta.dirname, "../..");
const dir = path.join(root, "docs/atlas-migration");
const clean = (x) =>
  x
    .replace(/<[^>]+>/g, "")
    .replaceAll("\\_", "_")
    .trim();
const tasks = [];
for (let n = 2; n <= 15; n++) {
  const source = `notion/part-${String(n).padStart(2, "0")}.md`;
  const text = fs.readFileSync(path.join(dir, source), "utf8");
  for (const match of text.matchAll(
    /### (MIG-\d{4}) — ([^\n]+)\n([\s\S]*?)(?=\n### MIG-|<\/content>)/g,
  )) {
    const [, id, title, body] = match;
    const field = (label) =>
      clean(
        body.match(new RegExp(`<b>${label}[^<]*<\\/b>([^\\n]+)`))?.[1] || "",
      );
    tasks.push({
      id,
      title,
      source,
      acceptance: `AC-${id.slice(4)}`,
      criterion: field(`AC-${id.slice(4)} / наблюдаемый pass-fail:`),
      dependencies: [...field("Зависимости:").matchAll(/MIG-\d{4}/g)].map(
        (m) => m[0],
      ),
      objective: field("Цель / пользовательский исход:"),
      preservation: field("Неприкосновенно в production:"),
      negative: field("Конкретный отрицательный сценарий:"),
    });
  }
}
assert.equal(tasks.length, 84);
assert(tasks.every((t) => t.criterion));
const seen = new Set(),
  visiting = new Set();
function visit(id) {
  if (seen.has(id)) return;
  assert(!visiting.has(id), `cycle at ${id}`);
  visiting.add(id);
  for (const dep of tasks.find((t) => t.id === id).dependencies) {
    assert(tasks.some((t) => t.id === dep));
    visit(dep);
  }
  visiting.delete(id);
  seen.add(id);
}
tasks.forEach((t) => visit(t.id));
const matrix = fs.readFileSync(path.join(dir, "notion/part-16.md"), "utf8");
const differences = matrix
  .split("\n")
  .filter((l) => /^\| DIFF-\d{4}/.test(l))
  .map((l) => {
    const cells = l.split("|").slice(1, -1).map(clean);
    return {
      id: cells[0],
      disposition: cells[1],
      migrations: [...cells[4].matchAll(/MIG-\d{4}/g)].map((m) => m[0]),
      decisions: [...cells[5].matchAll(/DEC-\d{4}/g)].map((m) => m[0]),
    };
  });
assert.equal(differences.length, 55);
const range = (a, b) =>
  Array.from(
    { length: b - a + 1 },
    (_, n) => `AC-${String(a + n).padStart(4, "0")}`,
  );
function criteria(file) {
  if (file.includes("material-difficulty"))
    return ["AC-0029", "AC-0042", "AC-0050", "AC-0061", "AC-0076", "AC-0077"];
  if (file.includes("quick-import")) return range(37, 41);
  if (file.includes("import-folder")) return range(35, 36);
  if (file.includes("atlas/appearance") || file.includes("atlas/provider"))
    return range(66, 68);
  if (file.includes("atlas/Select") || file.includes("atlas/Dropdown"))
    return ["AC-0071", "AC-0074"];
  if (file.includes("auth")) return range(6, 11);
  if (file.includes("interview") || file.includes("mock-"))
    return range(55, 61);
  if (file.includes("statistic")) return range(62, 65);
  if (
    file.includes("training") ||
    file.includes("recall-card") ||
    file.includes("settings.tsx")
  )
    return range(42, 54);
  if (file.includes("editor") || file.includes("fields"))
    return ["AC-0020", ...range(27, 34)];
  if (file.includes("library")) return range(17, 34);
  if (file.includes("home")) return ["AC-0014", "AC-0064"];
  if (file.includes("speech")) return ["AC-0054"];
  if (file.includes("example")) return ["AC-0050", "AC-0054"];
  return ["AC-0012", "AC-0013", "AC-0016", "AC-0072", "AC-0074"];
}
function walk(p) {
  return fs
    .readdirSync(p, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(p, e.name)) : [path.join(p, e.name)],
    );
}
const controls = [];
for (const [project, base] of [
  ["production", path.join(root, "web/src")],
  ["donor", "E:/go_pr/knowledge-platform UI-only/src"],
])
  for (const file of walk(base).filter((f) => /\.tsx$/.test(f))) {
    const code = fs.readFileSync(file, "utf8"),
      tree = ts.createSourceFile(
        file,
        code,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
    function scan(n) {
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const tag = n.tagName.getText(tree);
        if (
          [
            "button",
            "input",
            "select",
            "textarea",
            "a",
            "Link",
            "NavLink",
            "Route",
            "Select",
            "Combobox",
            "Button",
          ].includes(tag)
        ) {
          const anchor = path
            .relative(
              project === "production" ? root : path.dirname(base),
              file,
            )
            .replaceAll("\\", "/");
          controls.push({
            project,
            file: anchor,
            line: tree.getLineAndCharacterOfPosition(n.getStart()).line + 1,
            tag,
            attributes: n.attributes.getText(tree),
            acceptance: criteria(anchor),
            status: "CANDIDATE_REQUIRES_RUNTIME",
            route:
              tag === "Route"
                ? n.attributes.properties
                    .find((a) => a.name?.getText(tree) === "path")
                    ?.initializer?.getText(tree)
                : undefined,
          });
        }
      }
      ts.forEachChild(n, scan);
    }
    scan(tree);
  }
assert(controls.length > 0);
assert(controls.every((c) => c.acceptance.length));
const coverage = {
  source:
    "16 Notion plan parts fetched 2026-11-14; static controls are candidates, not executed coverage",
  tasks,
  differences,
  controls,
};
fs.writeFileSync(
  path.join(dir, "normative-inventory.json"),
  JSON.stringify(coverage, null, 2) + "\n",
);
const current = JSON.parse(
  fs.readFileSync(path.join(dir, "00_TRACEABILITY.json"), "utf8"),
);
current.normativeSource = "normative-inventory.json";
current.mappingStatus = "NOTION_STAGE3_VERIFIED_IDENTITIES_RUNTIME_PARTIAL";
for (const task of tasks) {
  const m = current.migrations.find((m) => m.id === task.id);
  m.dependencies = task.dependencies;
  m.normativeSource = task.source;
  const a = current.acceptance.find((a) => a.id === task.acceptance);
  a.criterion = task.criterion;
}
for (const d of differences) {
  const found = current.differences.find((x) => x.id === d.id);
  Object.assign(found, d, {
    mappingStatus: "NOTION_STAGE3",
    sourceVerified: false,
  });
}
fs.writeFileSync(
  path.join(dir, "00_TRACEABILITY.json"),
  JSON.stringify(current, null, 2) + "\n",
);
console.log(
  `PASS inventory: ${tasks.length} normative MIG/AC, ${differences.length} DIFF, ${controls.length} source controls, dependency DAG acyclic. Runtime statuses not upgraded.`,
);

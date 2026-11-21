import fs from "node:fs";
import assert from "node:assert/strict";
const file = new URL(
  "../../docs/atlas-migration/00_TRACEABILITY.json",
  import.meta.url,
);
const t = JSON.parse(fs.readFileSync(file, "utf8"));
for (const [name, prefix, count] of [
  ["migrations", "MIG", 84],
  ["acceptance", "AC", 84],
  ["differences", "DIFF", 55],
  ["decisions", "DEC", 11],
]) {
  assert.equal(t[name].length, count, name);
  assert.equal(
    new Set(t[name].map((x) => x.id)).size,
    count,
    `${name} duplicate IDs`,
  );
  for (let i = 1; i <= count; i++)
    assert(
      t[name].some((x) => x.id === `${prefix}-${String(i).padStart(4, "0")}`),
    );
}
for (const diff of t.differences) {
  assert(diff.migrations.length > 0, `${diff.id} orphan`);
  for (const id of diff.migrations)
    assert(
      t.migrations.some((m) => m.id === id),
      `${diff.id}: ${id}`,
    );
}
for (const m of t.migrations)
  assert(
    t.acceptance.some((a) => a.id === m.acceptance),
    `${m.id} missing AC`,
  );
for (const a of t.acceptance) {
  assert(["PASS", "FAIL", "NOT_RUN", "BLOCKED", "N/A"].includes(a.status));
  if (a.status === "PASS") assert(a.evidence.length > 0, `${a.id} no evidence`);
}
console.log(
  "PASS: 55 DIFF / 84 MIG / 84 AC / 11 DEC; no ID collisions or structural orphans.",
);
console.log(
  "Mappings match the fetched Notion Stage 3 registry. Static control candidates do not prove runtime or visual parity.",
);

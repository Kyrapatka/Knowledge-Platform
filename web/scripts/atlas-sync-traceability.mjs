import fs from "node:fs/promises";

const file = "docs/atlas-migration/00_TRACEABILITY.json";
const data = JSON.parse(await fs.readFile(file, "utf8"));
const review = await fs.readFile(
  "docs/atlas-migration/fidelity/AC_REVIEW.md",
  "utf8",
);
const rows = new Map(
  [...review.matchAll(/^\| (AC-\d{4}) \| ([A-Z_]+) \| (.*?) \|$/gm)].map(
    ([, id, status, note]) => [id, { status, note }],
  ),
);
if (
  rows.size !== 84 ||
  data.acceptance.length !== 84 ||
  data.migrations.length !== 84 ||
  data.differences.length !== 55
)
  throw Error("Traceability cardinality mismatch");
for (const ac of data.acceptance) {
  const row = rows.get(ac.id);
  if (!row) throw Error(`Missing current review ${ac.id}`);
  Object.assign(ac, row, {
    progress: row.status,
    currentReview: "fidelity/AC_REVIEW.md",
  });
}
const migrations = new Map(data.migrations.map((m) => [m.id, m]));
for (const migration of data.migrations)
  migration.status = rows.get(migration.acceptance).status;
const decisions = new Map(data.decisions.map((d) => [d.id, d]));
const diffLines = [
  "# Исходные55 DIFF — актуальная связь с приёмкой",
  "",
  "P — production-семантика; U — визуальный донор; D — решение пользователя. Статусы выведены из текущего AC_REVIEW.md, а не старого checkpoint. ACCEPTED_LIMITATION означает явно принятое исключение, а не реализованную отсутствующую функцию. Все решения и ограничения: USER_DECISIONS.md и ACCEPTANCE_LIMITS.md.",
  "",
  "Исторические sourceVerified/mappingStatus сохранены. Визуальное сравнение экранов: VISUAL_DIFF_REVIEW.md. Каждый AC содержит фактическое доказательство и границу.",
  "",
  "| DIFF | Исходный предмет | Текущие AC | Результат AC | Открытые решения |",
  "|---|---|---|---|---|",
];
for (const difference of data.differences) {
  const related = difference.migrations.map((id) => migrations.get(id));
  const statuses = related.map((m) => m.status);
  const pending = (difference.decisions || []).filter(
    (id) => decisions.get(id).status === "PENDING",
  );
  const status = statuses.includes("FAIL")
    ? "FAIL"
    : statuses.some((s) => !["PASS", "ACCEPTED_LIMITATION"].includes(s))
      ? "PARTIAL"
      : statuses.includes("ACCEPTED_LIMITATION")
        ? "ACCEPTED_LIMITATION"
        : "PASS_CHECKED_SCOPE";
  Object.assign(difference, {
    currentAcceptanceStatus: status,
    currentReview: "fidelity/DIFF_REVIEW.md",
    pendingDecisions: pending,
  });
  diffLines.push(
    `| ${difference.id} | ${difference.title.replaceAll("|", "/")} | ${related.map((m) => m.acceptance).join(", ")} | ${status} | ${pending.join(", ") || "—"} |`,
  );
}
const counts = {};
for (const { status } of rows.values())
  counts[status] = (counts[status] || 0) + 1;
Object.assign(data.verification, {
  checkedAt: new Date().toISOString(),
  acceptanceCounts: counts,
  review: "fidelity/AC_REVIEW.md",
});
await fs.writeFile(file, JSON.stringify(data, null, 2) + "\n");
await fs.writeFile(
  "docs/atlas-migration/fidelity/DIFF_REVIEW.md",
  diffLines.join("\n") + "\n",
);
console.log(
  JSON.stringify({
    acceptance: counts,
    differences: data.differences.length,
    pendingDecisions: data.decisions.filter((d) => d.status === "PENDING")
      .length,
  }),
);

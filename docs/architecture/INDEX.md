# Atlas architecture: execution entry point

Design baseline: 153 approved ADRs + GA-01--20, approved 2026-11-29. No implementation evidence is implied. Source: [Notion handoff](https://app.notion.com/p/42756bf1d038812a9d58dab224eaacbc).

Read [Final GA amendments](contracts/final-ga-01-20.md) first for affected clauses only. Explicit approved amendments supersede only the clauses they identify. Then use the relevant final module contract, the exact non-superseded original ADRs, and [product requirements](contracts/product-requirements.md). Stop on unresolved conflicts. Preliminary designs and historical evidence are not current implementation instructions.

- [Decision index](decision-index.json): all 153 original source links, module contracts, primary packages, and approval/evidence state.
- [Source manifest](source-manifest.json): exported-file hashes and provenance. Local byte hashes are not proof of implementation.
- [Roadmap](../implementation/ROADMAP.md): R00--R28; R08 design is approved, code and tests remain pending.
- [R00 plan](../implementation/active/R00-baseline.md) and [baseline evidence](../implementation/evidence/R00-baseline.md).
- [План реализации R01–R28 и задания `/goal`](../implementation/active/ATLAS-execution.md).
- [Existing Harness Audit](../harness-audit.md) and [current CI and local checks](../ci.md).
- [Roles](contracts/roles.md), [acceptance criteria](contracts/acceptance-criteria.md).

## Module routes

| ADRs | Contract |
|---|---|
| 001--008 | [Foundation originals](contracts/foundation/) |
| 009--020 | [Access](contracts/access.md) |
| 021--032 | [Links](contracts/links.md) |
| 033--049 | [Documents](contracts/documents.md) |
| 050--062 | [Versions](contracts/versions.md) and GA-20 |
| 063--078 | [Import/export](contracts/import-export.md) |
| 079--092 | [Learning](contracts/learning.md) |
| 093--108 | [Publishing](contracts/publishing.md) |
| 109--122 | [Articles](contracts/articles.md) |
| 123--133 | [Workshop](contracts/workshop.md) |
| 134--153 | [Production](contracts/production.md) |

Before a slice, use the index to retrieve the exact required originals into `adr/` and record their source URLs and revision/hash. The initial snapshot includes full originals ADR001--008 and [ADR134](adr/ADR-134.md); 144 originals are indexed, not copied. If a necessary original is unavailable, block that affected work. Never substitute a summary for a missing requirement. No live Notion access is needed during a slice after its required source freeze.

Preserve existing application behavior, current authorization, learning algorithms and data. Reuse existing CI, OpenAPI, real PostgreSQL integration, Playwright and UI handoff infrastructure. Read the actual current repository first. Architecture documents are requirements, not proof of deployed code. No independent new governance system, blanket rewrite, or silent change to an approved contract.

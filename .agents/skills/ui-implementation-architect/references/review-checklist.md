# Architecture and implementation review checklist

Use after implementation evidence is available or when reviewing a handoff. Mark each check `verified`, `failed`, `unverified`, or `not applicable`.

- Scope: only approved screens, interactions and contracts changed; no silent removals or cross-section navigation edits.
- Architecture: component ownership clear; no duplicated derived state; dependencies justified; no speculative framework.
- Mock honesty: UI-only clearly simulated, no accidental real network/write operations; deterministic fixtures.
- Behavior: all visible controls functional; navigation and reset correct; errors recoverable; no stale state leakage.
- Viewports: long text, narrow width, content overflow and key visual relationships verified.
- Accessibility: labels, keyboard reachability, focus, semantic feedback and contrast reviewed where applicable.
- Testing: expected cases covered; browser evidence or screenshots where available; no 'pass' asserted for unrun checks.
- Transferability: differences between prototype and production captured; contracts verified or explicitly unknown.
- Reporting: implementation deviations and remaining issues called out with severity and ownership.

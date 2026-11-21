# Compact report example (illustrative, not an actual audit)

**Scope:** Quick Import step navigation and draft recovery. Evidence: a user-provided recording only. Did not run the app or inspect source.

**Conclusion:** If the recording depicts current behavior, returning to a previous import step is blocked, creating rework risk.

| ID | Observation / evidence | Impact | Severity / confidence | Recommendation | Acceptance |
|---|---|---|---|---|---|
| UX-01 | At 00:24, selecting step 1 does not change the displayed panel | Users cannot correct earlier input without restarting | 3 provisional / likely | Make permitted steps navigable while preserving draft state | Navigation between permitted steps works; entered text is preserved; invalid transitions communicate the reason |

**Trade-off:** Direct navigation can bypass validation unless step availability is explicit.

**Adjacent opportunities (out of requested scope):** None evidenced.

**Validation gaps:** Reproduce in a live build, test keyboard navigation and mobile viewport. The example is hypothetical and is not a claim about the current state of Knowledge Platform.

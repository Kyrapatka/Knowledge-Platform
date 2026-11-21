# Frontend technical specification template

Use enough detail for a developer/Codex to implement without inventing product behavior. Omit genuinely irrelevant fields but do not omit important constraints.

1. **Decision:** chosen technical direction, evidence and trade-off.
2. **Context:** requested screen(s), approved UX version, approved design-system version, target repository/mode and inspected source references.
3. **Scope / non-goals:** exact changes and protected behavior.
4. **Component architecture:** routing/layout boundaries, named components, ownership, reuse, props/events, keyboard/focus duties.
5. **Models and contracts:** real entities vs mock fixture shapes; sources, unknowns, constraints, mapping and divergence.
6. **State & transitions:** state owner; invariants; action -> precondition -> state change -> visible feedback; reset, back, retry, cancel and persistence behavior.
7. **Mocks:** fixtures, deterministic scenarios, simulated latency/error rules and clear indication that they are not real backend behavior.
8. **Presentation:** approved layout hierarchy, tokens, visual invariants, breakpoints driven by content, responsive alternatives, loading/empty/error/success states.
9. **Test matrix:** scenario, setup, action, expected visible outcome, verification type (manual / unit / browser / visual), priority.
10. **Acceptance criteria:** independently testable, numbered, split by behavior / visual / accessibility / compatibility.
11. **Risks and assumptions:** verified facts vs unknowns, integration impact, migration costs, rollback path where appropriate.
12. **Approval boundary and handoff:** local decisions, decisions needing explicit approval, what to forward to Codex Prompt Engineer.

## Example: Quick Import reset

- Action: choose `Start Over` while a draft exists.
- Expected state: prototype's current import draft, validation messages, pending selection and progress return to initial state. Do not claim server-side deletion.
- Visible feedback: initial import input is shown, prior errors are cleared.
- Edge case: no draft exists -> remains in initial state without an error.
- Acceptance: after reset, changing steps does not resurrect stale imported content.
- Compatibility note: ask whether production stores server drafts before claiming exact reset semantics.

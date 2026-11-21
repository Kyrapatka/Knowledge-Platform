# Audit methodology and severity anchors

## Severity: Nielsen Norman Group 0–4

Consider **frequency**, **impact**, and **persistence** (plus task criticality). The severity number expresses *user harm/urgency*, not confidence or implementation effort.

- **0 — Not a demonstrated usability issue.** Do not list as a defect; could be a preference or unconfirmed concern.
- **1 — Cosmetic.** Low task impact; fix opportunistically.
- **2 — Minor.** Causes friction, but users can readily recover; low priority.
- **3 — Major.** Significantly blocks or delays important tasks; high priority.
- **4 — Catastrophic.** Prevents a critical task or creates serious loss/harm; resolve before release.

Do not label every broken detail a 4. A broken primary flow might be 3 or 4 depending on recovery and consequences. Where no user testing exists, call the rating provisional and explain its basis. Prioritize confirmed high-impact issues ahead of speculative visual refinements.

Source: https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/

## Evaluation lenses

- Task usability: discoverability, affordances, actions, feedback, prevent/recover from errors.
- User flow: entry, steps, backtracking, cancellation, completion, consequences.
- Content: labels, hierarchy, density, readability, clarity, terminology.
- States: loading, empty, partial, validation, failure, success, lengthy content.
- Consistency: recurrent interaction rules and patterns.
- Responsive: width-dependent usability, touch targets, overflow, navigation.
- Accessibility: keyboard navigation/focus, names/labels, contrast, non-color signals, semantics. Reference the exact relevant WCAG 2.2 criterion only when reliably applicable.

Accessibility reference: https://www.w3.org/TR/WCAG22/

## Verification and disclosure

- **Confirmed:** observed in interaction, clearly supported by provided recording/image, or otherwise directly established.
- **Likely:** inferential issue with supporting evidence; explain missing live verification.
- **Needs validation:** insufficient evidence to substantiate a defect; list a specific check, not an assertion.
- Keep functional defects distinct from UX problems, aesthetic preferences, and architectural risks.
- A screenshot shows a state, not necessarily whether a click works. Code indicates possible behavior, not necessarily the user experience.
- Severity and confidence are independent: a potentially catastrophic risk may still be unconfirmed.

## Audit depth

- Focused task: analyze the target interaction, its immediate predecessors/successors, key error and recovery cases.
- Complex workflow: inspect multiple states and connected screens as needed for end-to-end usability.
- High-stakes or irreversible actions: emphasize confirmation, unintended action, cancellation, data-loss/recovery, and clear feedback.
- Stop at the boundary of related flows; log material extras separately, without researching unrelated modules by default.

# UI-only and production compatibility protocol

The UI-only project is a **visual and interaction prototype**, not a fork of production functionality.

For each nontrivial feature, record:

| Dimension | Verified production behavior | UI-only proposed behavior | Mismatch | Transfer implication |
| --- | --- | --- | --- | --- |
| Entity fields | known fields or unknown | fixture shape | same / approximate / different | mapping or redesign |
| Validation | observed / documented / unknown | client simulation | same / approximate / different | server contract verification |
| Permissions | observed / documented / unknown | visible mock roles | same / approximate / different | enforcement remains on server |
| Persistence | local / server / unknown | local ephemeral state | same / approximate / different | integration and error handling |
| Workflow transitions | documented / observed / unknown | prototype transition list | same / approximate / different | required API and state work |

Rules:

- Never invent production endpoint URLs or claim real contracts were checked without inspecting them.
- Distinguish appearance changes from domain-semantic changes.
- Preserve important domain meaning even if the visual metaphor changes.
- A mock success state is not production success; mocked authorization is not access control.
- Mark unknown production details as `unverified`; decide a plausible prototype behavior only when it does not silently bind production design.
- If an approved UX requires a real business-rule or API change, surface it for separate approval, never hide it inside a visual task.
- Do not automatically copy UI-only code into production. Evaluate reusable components case by case against production styles, state, accessibility, contracts and dependencies.

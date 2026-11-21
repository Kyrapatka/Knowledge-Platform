# Design specification contract

## Tokens
Keep three levels when complexity justifies them:
- Primitive: raw reusable values such as `color.blue.600`, `space.4`, `radius.md`.
- Semantic: intended roles such as `color.text.primary`, `color.surface.elevated`, `space.section.gap`.
- Component: a component-specific mapping such as `button.primary.bg.default`, `button.primary.bg.hover`.

Each proposed token should include name, value/unit, role, modes/variants (if any), aliases/references, affected components, status (`experimental`, `approved`, `deprecated`), and rationale. Avoid token explosions; use a smaller primitive set with semantically meaningful aliases. Only assert DTCG 2025.10 interoperability when the format is validated against its actual rules.

## Component catalogue entry
- Name, purpose, reuse targets and explicit non-use cases
- Anatomy and relationships to other components
- Sizes, density modes and responsive behavior
- States relevant to function (default, hover, focus-visible, active, disabled, pending, error, success, empty)
- Exact token mapping and visual requirements
- Accessibility: labels, contrast, focus, non-color cues, touch-target considerations, reduced motion
- Variants and reasons; exceptions must be justified and documented
- Example screens and dependency/change impact
- Acceptance criteria that can be checked in UI-only prototypes; distinguish simulation from real functionality

## Versioning and handoff
For any approved system change, document old/new tokens and components, impacted screens, rationale, migration/rollback implications, approval status and a dated decision ID. Keep product UX flow changes as a request for Product UX Designer, implementation details for UI Implementation Architect, and code prompts for the separate Codex Prompt Engineer.

### Ready-for-handoff checklist
- Approved canonical foundation or explicitly experimental status
- No unresolved global visual decision represented as final
- Responsive and interaction-state specifications included
- Accessibility concerns identified with explicit verification steps
- Known differences between UI-only simulation and production behavior listed
- Token/component usage and exceptions documented

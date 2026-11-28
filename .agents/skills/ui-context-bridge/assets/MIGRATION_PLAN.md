# Incremental migration plan

Ledger revision; donor and production snapshot; scope and baseline; coverage limitations; approved decisions; preserved production invariants.

## Disposition matrix
| Feature / AC | Donor evidence | Production evidence | Strategy | Ready/provisional/blocked | Reason / next step |
|---|---|---|---|---|---|

## Dependency-ordered slices
For each MIG-ID: feature/AC IDs, dependency slice IDs, donor path/symbol, target path/symbol or explicit discovery gap, real API/data contract, preserved behavior, exact implementation scope, test-first cases, test/browser checks, rollback, acceptance evidence.

## Blockers and exclusions
Unapproved or incomplete donor behavior, missing contracts, donor-only tools, already satisfied features, unresolved dependencies; do not execute these silently.

## Final verification
Per-AC tests and affected production regression suite, snapshot evidence, return report and revision-aware ledger update.

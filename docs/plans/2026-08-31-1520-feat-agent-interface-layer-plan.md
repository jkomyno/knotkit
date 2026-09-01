---
title: 'Agent Interface Layer - Plan'
type: feat
date: 2026-08-31
topic: agent-interface-layer
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
product_contract_source: session
execution: code
---

# Agent Interface Layer - Plan

## Goal Capsule

- **Objective:** Make Knotkit answerable by a coding agent that has never opened it, working in someone else's
  repository, on a budget, without reading source.
- **Means:** Add the missing rung of the disclosure ladder — a checked-in, drift-verified capability record per package
  — and derive every routing document and distributable skill from it.
- **Coherence claim:** The tree already obeys five invariants. This work makes them machine-checkable and machine-read,
  so they compound instead of eroding.
- **Stop conditions:** Do not present the layer as complete while any publishable package lacks a record, while any
  routing document is hand-maintained, or while `check:capabilities` is absent from the verification set.

---

## Product Contract

### Summary

Knotkit's structures are well documented for a reader who is already inside the repository. They are expensive for the
reader who is not: an agent in a third-party repository asking "which structure fits this?" must currently clone or
fetch several READMEs, each thousands of tokens, to extract a fifty-token answer, and has no machine-readable way to
enumerate what exists.

This contract adds the agent interface layer: the design documents that state the system's invariants, a capability
record per package, generated routing artifacts, and a distributable skill bundle that carries the routing into foreign
repositories. It also closes the naming and enumeration gaps that would make those artifacts lie.

### Problem Frame

Three concrete gaps make the tree less legible than its documentation quality suggests.

1. **No machine-readable inventory.** `SKETCH_KINDS` and `SCALAR_KINDS` prove the pattern inside one package, but there
   is no artifact that enumerates packages, factories, kinds, and error codes together. Every consumer that wants that
   view builds it by hand and it goes stale.
2. **Enumerations were half-closed.** `disjoint-set`, `heap`, `trie`, and `snapshot-set` exported `*Kind` types but no
   runtime `*_KINDS` array and no `kind → factory` table, so a caller could not sweep every layout without naming each
   one — exactly the coupling `problems/*` was built to avoid, solved there privately, per problem, three times over.
   _Closed by U1: every one of them now exports its
   `_\_KINDS`array, its`_\_LAYOUTS`table where the factories share a construction contract, and a`layouts.test.ts` that
   keeps the two in agreement._
3. **Names drift between planes.** `soaDisjointSet` reports `kind: 'struct-of-arrays'`. The abbreviation is banned for
   kinds but reached the export plane, so neither name predicts the other. The `trie` README's section order also
   diverges from the order `CONTRIBUTING.md` prescribes, so "mirror the closest sibling" and "follow the checklist" give
   different answers.

### Key Decisions

- **Capability records are checked in and drift-checked, not generated from prose.**
  `(chosen over generating them from README parsing because prose is the wrong source of truth and a parser would encode the drift instead of catching it.)`
  Governs U2, U3.
- **Code is upstream of the record; the record is upstream of every routing document.**
  `(chosen over hand-maintained routing tables because a stale tier-0 answer is worse than no tier-0 answer: it converts a cheap read into a wrong one.)`
  Governs U3, U4.
- **Distributable skills live in `skills/` at the repository root, separate from `.agents/skills/`.**
  `(chosen over one directory because the audiences differ: `.agents/skills/`serves agents changing Knotkit,`skills/` serves agents using it elsewhere, and conflating them ships repository-internal conventions to third parties.)`
  Governs U5.
- **No `@knotkit/all` facade and no runtime registry.**
  `(chosen over a barrel package because discovery is a build-time concern and a barrel defeats the browser bundle boundary every package is designed around.)`
  Governs U2.
- **Public `*_LAYOUTS` tables, not just `*_KINDS` arrays.**
  `(chosen over enumerating kinds only because a kind an agent cannot construct from is half an answer; the table is what makes a layout sweep possible in a foreign repository.)`
  Governs U1.
- **Renames are breaking changes and are landed before the first publication.**
  `(chosen over deprecation aliases because no package is on npm yet, and a synonym is the most expensive kind of drift.)`
  Governs U6.

### Requirements

#### Enumeration and naming

- R1. **Closed runtime enumerations:** Every package with more than one layout behind one contract exports a frozen
  `*_KINDS` array and a frozen `*_LAYOUTS` record mapping each kind to its factory. Applies to `disjoint-set`, `heap`,
  `trie`, and `scalar-sketch`; `snapshot-set` exports `*_KINDS` for its single kind so the shape is uniform.
- R2. **Plane agreement:** Every qualifier in an export name appears in the corresponding `kind`, and every kind is
  reachable from an export name a reader could guess. `soaDisjointSet` becomes `structOfArraysDisjointSet`.
- R3. **One vocabulary:** `docs/design/vocabulary.md` is the settlement site for any name the tree has not used. A new
  word is added there in the same change that introduces it, never generalized afterwards.

#### Capability records

- R4. **One record per publishable package:** `packages/<name>/knotkit.capability.json`, listed in `files`, following
  the schema in `docs/design/capability-records.md`.
- R5. **Caller-vocabulary routing:** Every record carries `solves` written in the caller's words and a mandatory
  `notFor` list in which every entry routes somewhere, inside or outside Knotkit.
- R6. **Predicates, not advice:** Every `kinds[].chooseWhen` is a predicate over facts the caller has — sizes, operation
  mixes, key types, memory ceilings. "Prefer", "consider", and "usually" are rejected in review.
- R7. **Drift is a build failure:** `check:capabilities` resolves each package's built entrypoint and asserts a
  bijection between the record's `factories[].name`, `kinds[].value`, and `errors.codes` and the emitted surface. It
  joins the release verification set.
- R8. **Generated index:** `capabilities:build` emits `docs/capabilities/index.json` from the per-package records, and
  the check fails when the index is stale.

#### Routing artifacts

- R9. **Tier-0 router:** `docs/CHOOSING.md` routes from problem statement to package and entry point, and its router
  table is generated from the capability index.
- R10. **Section-order parity:** Every package README follows the section order `CONTRIBUTING.md` prescribes, or
  `CONTRIBUTING.md` is amended to the order the packages actually use. The two must not disagree.

#### Distributable skills

- R11. **Harness-neutral skill bundle:** `skills/knotkit-select/` guides any agent from a use case to a package,
  factory, and layout. Frontmatter carries `name` and `description` only, with no harness-specific fields, and the
  description leads with capability and trigger phrases.
- R12. **Skills carry the inventory:** The skill bundles the generated capability index as a reference file so it works
  without network access, and the drift check covers the bundled copy.
- R13. **Second and third skills, once the first is proven:** `knotkit-reproduce` for seeded, replayable results, and
  `knotkit-integrate` for wiring Knotkit into a foreign repository with the `injection`/`injectables` split.

#### Quality

- R14. **Records are tested like code:** A unit test per package asserts its record parses, satisfies the schema, and
  matches the package's exports. The schema itself is a checked type, not a comment.
- R15. **No claim without an address:** Any performance statement added to a record or skill cites a benchmark case, and
  where published, an evaluation record path.

### How This Work Fits Together

<!-- ce-section: work-relationships -->

- **Owned here:** the design documents, capability records, generated routing artifacts, the enumeration and naming
  closures required to make them true, and the distributable skill bundle.
- **Consumed, unchanged:** every package's existing public contract, except the renames in R2 and the additive exports
  in R1.
- **Enabled consumer — third-party agents:** an agent in another repository resolves a structure choice from the bundled
  index without cloning this tree.
- **Adjacent — [`reducible scalar sketches`](./2026-08-29-1600-feat-reducible-scalar-sketches-plan.md):** that contract
  already exports `SKETCH_KINDS` and `SCALAR_KINDS`, which is the pattern R1 generalizes. `scalar-sketch` is the pilot
  package for the record schema because it is the most parameterized and therefore the hardest case.

### Key Flows

#### F1 — A foreign agent chooses a structure

1. The agent loads `knotkit-select` and reads the bundled capability index.
2. It matches the task against `solves` and `notFor` across records.
3. It reads the winning record's `kinds[].chooseWhen` predicates against the caller's actual sizes and operation mix.
4. It writes the call against the record's `factories[]` signature and `throws` codes, opening a README only if the
   record left a question open.

Covers R4–R6, R9, R11–R12.

#### F2 — A contributor adds a package

1. The contributor mirrors the closest sibling, per `CONTRIBUTING.md`.
2. They add the `*_KINDS` and `*_LAYOUTS` exports, the record, and the README sections in the prescribed order.
3. `check:capabilities` fails until the record and the exports agree in both directions.
4. `capabilities:build` regenerates the index, the router table, and the skill's bundled copy in one step.

Covers R1, R4, R7–R10.

#### F3 — A layout is added to an existing package

1. The kind is added to `*_KINDS` and the factory to `*_LAYOUTS`.
2. Exhaustiveness failures surface at every dispatch site, including deserialization.
3. Every sweep that iterates `*_LAYOUTS` — property tests, benchmarks, `problems/*` presets — covers it without edits.
4. The record gains one `kinds[]` entry, or the check fails.

Covers R1, R7.

---

## Execution

Units are dependency-ordered. Each ends green.

| Unit | Scope                                                                                                                                                                                                                                                                                                                                                                                  | Depends on |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------- |
| U0   | Design documents: `agent-interface.md`, `capability-records.md`, `vocabulary.md`, `docs/CHOOSING.md` (hand-written first pass), and the `AGENTS.md` / `CONTRIBUTING.md` / `README.md` amendments they oblige                                                                                                                                                                           | —          | done    |
| U1   | `*_KINDS` and `*_LAYOUTS` exports across `disjoint-set`, `heap`, `trie`, `snapshot-set`; kind validation narrowed through one `is*Kind` predicate per package; `layouts.test.ts` per package; sweeps switched to iterate the tables where a row carries nothing but the kind (`disjoint-set`, `trie` — `heap`'s rows also carry an expected order and an arity, so they stay explicit) | U0         | done    |
| U2   | Record schema as a checked TypeScript type plus the `scalar-sketch` pilot record                                                                                                                                                                                                                                                                                                       | U0         | —       |
| U3   | Records for the remaining nine packages; `capabilities:build`; `check:capabilities`; wired into `verify`                                                                                                                                                                                                                                                                               | U1, U2     | —       |
| U4   | `docs/CHOOSING.md` router table switched to generated; README section-order parity (R10) — parity done, generation pending                                                                                                                                                                                                                                                             | U3         | partial |
| U5   | `skills/knotkit-select/` with the bundled index and its drift check — skill written, index and drift check pending                                                                                                                                                                                                                                                                     | U3         | partial |
| U6   | Renames: `soaDisjointSet` → `structOfArraysDisjointSet`, plus any other plane disagreement U0 surfaced; `problems/*` updated                                                                                                                                                                                                                                                           | U1         | done    |
| U7   | `knotkit-reproduce` and `knotkit-integrate` skills                                                                                                                                                                                                                                                                                                                                     | U5         | —       |

### Verification

Per unit: the narrowest package check. Before handing off:

```bash
bun --bun run lint:ci
bun --bun run typecheck
bun --bun run test
bun --bun run build
bun --bun run check:exports
bun --bun run check:capabilities
bun --bun run check:packed
```

### Deferred

- Publishing the skill bundle to a registry. It ships in the repository first; distribution is a separate decision once
  the packages are on npm.
- A `docs/capabilities/index.json` schema version. The index is generated and consumed in-repo until a third party
  depends on it, at which point it gains the versioning rules the wire formats already have.
- Records for `problems/*`. They are private and never published; the router deliberately points to them as worked
  examples rather than as capabilities.

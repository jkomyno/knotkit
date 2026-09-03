---
name: typescript
description:
  Implement or review strict TypeScript in Knotkit. Use for exported APIs, package boundaries, project references,
  declaration emit, compiler failures, type-only imports, unsafe values, assertions, or changes involving
  isolatedDeclarations, isolatedModules, and verbatimModuleSyntax. Do not use for routine edits that follow nearby code.
---

# TypeScript

Keep changes compatible with Knotkit's strict ESM workspace and public package boundaries.

## Workflow

1. Read the owning package manifest, TypeScript configuration, public entrypoint, nearby code, and tests.
2. Reproduce compiler failures with the narrowest package typecheck.
3. Infer local types. Give exported values explicit types when declaration emit or public clarity requires them.
4. Treat untrusted values as `unknown` and narrow or decode them. Confine unavoidable assertions or `any` to the
   smallest boundary.
5. Update package dependencies, project references, and export maps together when a boundary changes.

Use `import type` under `verbatimModuleSyntax`. Prefer named library exports and consume workspace packages through
declared entrypoints.

Model variants with discriminated unions, and export the closed enumeration beside each one: a frozen `*_KINDS` array
and a frozen `*_LAYOUTS` record from kind to factory. Adding a variant must then fail at every dispatch site rather than
passing silently, and every sweep that iterates the table covers it without an edit. Keep the export name and the `kind`
in agreement — a qualifier in one appears in the other. Update the package's `knotkit.capability.json` in the same
change as the export it describes; see `docs/design/capability-records.md`. Use interfaces for extensible public object
contracts and type aliases for unions, intersections, and mapped types. Prefer `as const satisfies` for checked
literals. Use a reasoned `@ts-expect-error` only when the incompatibility cannot be expressed safely.

Keep clocks, randomness, networks, filesystems, environment values, and process state behind explicit boundaries when
tests need control. Apply the `testing` skill for behavior changes.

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

Source that several modules share, but that no module exports, lives in `packages/__internal__`, outside every module
directory. `packages/tsconfig.build.json` compiles it with `types: []`, the runtime-neutral overrides in
`.oxlintrc.jsonc` lint it beside `packages/*/src`, and the build emits it as a chunk that the importing entrypoints
reference, so it never becomes a public subpath. Module source reaches it by relative path, which the layer rule allows
because `packages/__internal__` is not a module. Root scripts and module demos are typechecked only by
`bun run typecheck:scripts`, which reads `scripts/tsconfig.json` and is what the root `typecheck` ends with; add a file
there rather than to a package program.

Model variants with discriminated unions, and export the closed enumeration beside each one: a frozen `*_KINDS` array
and a frozen `__*_LAYOUTS` record from kind to factory. Adding a variant must then fail at every dispatch site rather
than passing silently, and every sweep that iterates the table covers it without an edit. Keep the export name and the
`kind` in agreement — a qualifier in one appears in the other. Update the package's `knotkit.capability.json` in the
same change as the export it describes; see `contributing/design/capability-records.md`. Use interfaces for extensible
public object contracts and type aliases for unions, intersections, and mapped types. Prefer `as const satisfies` for
checked literals. Use a reasoned `@ts-expect-error` only when the incompatibility cannot be expressed safely.

Keep clocks, randomness, networks, filesystems, environment values, and process state behind explicit boundaries when
tests need control. Apply the `testing` skill for behavior changes.

## Opaque scalar inputs

Use a package-local branded primitive when a caller can establish a domain invariant once and reuse the value across
operations. Export the type and a frozen, same-named constructor value from the public entrypoint. See
`problems/budget-allocation/src/budget.ts` for `Budget.make`. Keep the unique symbol private, check the input before
casting, and document the constructor’s package error. The returned value keeps its primitive runtime representation.

Declare solver parameters and option fields with the opaque type. Check the public signature in a type test so that
widening a parameter to `number` fails typecheck. Construct values when loading fixtures, generating test inputs, or
reading options. Pass them through to solvers and keep construction outside timed benchmark bodies. Arithmetic returns
an ordinary number. Construct a new domain value when that result crosses the boundary again. For a constraint involving
two inputs, such as an endpoint belonging to a particular graph, check the relationship while constructing the owning
structure.

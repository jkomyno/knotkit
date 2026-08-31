# Repository guidance

`AGENTS.md` is the canonical repository-wide AI guidance file. `CLAUDE.md` is a symlink to it.

## Project

Knotkit is a TypeScript collection of data structures, algorithms, and utilities for browsers and Bun. Packages are
published independently under `@knotkit/*`.

Keep modules focused, deterministic, and readable. Add a shared abstraction only after more than one package needs the
contract.

## Rules

- Put each module in `packages/<name>`. Expose deliberate entrypoints with the `@knotkit/source` condition.
- Put each benchmarked problem solution in `problems/<name>`. These packages are private, never published, and never
  built. They consume `@knotkit/*` through public entrypoints and exist to measure real workloads against the shipped
  structures.
- Import workspace packages through their public entrypoints. Never reach into another package's source or build output.
  When a package gains a workspace dependency, declare it in that package's manifest and run `bun install`.
- Before creating a package or problem, read the closest sibling and mirror it: manifest shape, file layout, injection
  and preset-table structure, test-support helpers, README sections, and documentation depth. Diverge only for a reason
  the code or README states.
- Keep browser-compatible packages free of runtime-specific APIs unless their contract requires them. Avoid runtime
  dependencies when a small local implementation is clearer.
- Expose a stateful data structure as a factory function returning a documented interface, not a class. Keep state and
  helpers in closure scope, so the declaration emit carries the contract and nothing else, and so a factory stays a
  value that callers, tests, and deserializers can pass around.
- Give interchangeable implementations of one contract a serializable discriminant, such as `kind`. Dispatch on that
  discriminant rather than on `instanceof`, which does not survive serialization, realms, or duplicate bundle copies.
- Write every `kind` value in lowercase kebab-case, spelled out. No abbreviations: `struct-of-arrays`, not `soa`;
  `binary-priority-queue-min`, not `pq-binary-min`. A single-word literature spelling that is conventionally
  unhyphenated keeps its spelling (`hyperloglog`, `minhash`). Name the axis that actually discriminates the
  implementations — for two trie layouts that are both segmented, that axis is `uncompressed` against `compressed`, not
  `segment`.
- Export the closed enumeration beside every discriminated union: a frozen `*_KINDS` array of the `kind` values and a
  frozen `*_LAYOUTS` record mapping each kind to its factory. A kind a caller can name but not construct from is half an
  answer; the table is what lets a sweep cover every layout without naming one, which is how property tests, benchmarks,
  and `problems/*` presets stay complete when a layout is added. Derive the `*Kind` union from the array, never the
  reverse, and narrow untrusted input through one `is*Kind` predicate per package rather than restating the list.
- Keep the export plane and the discriminant plane in agreement. Every qualifier in an export name appears in the
  corresponding `kind`, and every kind is reachable from an export name a reader could guess. An abbreviation banned in
  a `kind` is banned in the export that returns it, and in the module that defines it.
- Declare every callable member of an exported interface as a `readonly` arrow property
  (`readonly push: (value: A) => void`), never method syntax. Method-syntax parameters compare bivariantly, which lets
  an implementation widen unsoundly through a union of layouts; arrow properties stay strictly contravariant under
  `strictFunctionTypes` and survive the destructuring that the factory-closure style invites.
- Throw only package-scoped subclasses of `@knotkit/errors` from `src/`, carrying a code from that package's closed
  `*_ERROR_CODES` list. Never throw bare `Error`, `RangeError`, or `TypeError`; when a throw would guard an unreachable
  state, restructure the code so the state cannot occur instead.
- Keep each validation rule in one module per package. Do not restate a bound, constant, or error message at a second
  call site; extract a shared internal assertion instead.
- Prefix a package's error constants and error classes with the package's own name, not with the name of the structure
  it ships: `@knotkit/trie` throws `TrieParseError` carrying a code from `TRIE_ERROR_CODES`, even though the structure
  is a `SegmentedTrie`. Declare the per-category list (`*_INVALID_INPUT_ERROR_CODES`, `*_PARSE_ERROR_CODES`) as the
  canonical `as const` array and derive the aggregate `*_ERROR_CODES` from it, in that direction, whether the package
  has one category or several.
- Name serialization with `serialize*` and `deserialize*`. Add a format suffix only when a package ships more than one
  format, and leave the canonical format unsuffixed: `serializeScalarSketch` for binary, `serializeScalarSketchJson`
  beside it. Do not introduce a third verb — `parse`, `restore`, and `project` in this position all read as a different
  operation. `ParseError` stays the category name for a decode failure.
- Expose emptiness as `readonly size: number` alone. Callers write `size === 0`; no container ships `isEmpty`.
- Reserve `snapshot()` for a read of current state. An operation that mints a new snapshot identity is
  `createSnapshot()`, because it mutates.
- Prefer the accessor name the neighbouring packages already use: `has`, `add`, `delete`, `size`, and lazy
  `elements()`/`values()`/`keys()`/`entries()`. No `get` prefix on an accessor. Where a domain has a settled verb of its
  own, use it — `push`/`pop` for a heap, `set` for a keyed store, `update` for a sketch — rather than flattening every
  structure to one vocabulary.
- Document complexity, mutation, and failure behavior when consumers need them for correct use, including a `@throws`
  entry naming the error class and codes on every public function that can throw.
- Property-test every data structure with `fast-check` and `@fast-check/vitest`. Cover public invariants,
  reference-model equivalence, and generated operation sequences for stateful APIs. Keep explicit edge-case and
  regression tests.
- Give every publishable package a benchmark suite under `__tests__/bench`, register a `bench` Vitest project, expose
  `bench` and `bench:watch` scripts, and document how to run it. Benchmark representative public workloads with
  deterministic inputs and a relevant baseline when one exists. Keep setup outside timed bodies and treat benchmarks as
  performance evidence, not correctness tests.
- Follow the strict root TypeScript configuration and project references. Keep declaration emit valid.
- Use Bun and existing scripts. Keep shared configuration at the root and package configuration beside its owner.
- Treat `.mise.toml` as the Bun source of truth. Keep `packageManager` aligned with it.
- Keep hooks in `lefthook.yml` and staged checks in the root `lint-staged` configuration.
- Do not edit generated output, dependency directories, or lockfile sections by hand.
- Give each publishable package its own copy of the root LICENSE, listed in `files`, so the npm tarball carries it. In
  `problems/*`, link the root LICENSE from the README instead of duplicating the file.
- Give every publishable manifest `keywords`, `homepage` pointing at the package's README on the default branch, and
  `bugs` pointing at the repository issues. The `description` is the package's canonical one-liner: reuse it verbatim as
  the package's bullet in the root README, and let the package README's opening paragraph expand it rather than restate
  it differently.
- Export a `*_PACKAGE_VERSION` constant only from a package whose serialized output carries a producer version. It is
  part of the wire contract, not a convention every package follows.
- Add a changeset for consumer-visible changes after the affected package is published.

See `CONTRIBUTING.md` for the package and problem checklists these rules compress.

## Local skills

- Read `.agents/skills/typescript/SKILL.md` for exported APIs, package boundaries, unsafe values, declaration emit, or
  typecheck failures.
- Read `.agents/skills/testing/SKILL.md` when adding, changing, debugging, or reviewing tests.
- Apply both when a change affects TypeScript behavior and its verification.

## Verification

Run the narrowest relevant check while iterating. Before handing off code or configuration changes, run:

```bash
bun --bun run lint:ci
bun --bun run typecheck
bun --bun run test
bun --bun run build
```

For documentation-only changes, run `bun --bun run lint:ci` unless the documentation describes executable behavior that
needs another check.

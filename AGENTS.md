# Repository guidance

`AGENTS.md` is the canonical repository-wide AI guidance file. `CLAUDE.md` is a symlink to it.

## Project

Knotkit is a TypeScript collection of data structures, algorithms, and utilities for browsers, Node.js, and Bun. Knotkit
publishes one package, `knotkit`, with no dependencies and no root entrypoint. Each directory under `packages/` is a
module of it, imported by its subpath: `knotkit/<name>`. The rules below say "package" for one of those modules, and
name `knotkit` when they mean the published package.

Keep modules focused, deterministic, and readable. Add a shared abstraction only after more than one package needs the
contract.

Knotkit's largest consumer group is coding agents working in other repositories. Five invariants hold in every package
so that an agent who has read one can predict the rest: a capability is a factory; a variant is a `kind`; a failure is a
code; nondeterminism is injected; a claim has an address. `contributing/design/agent-interface.md` explains what each
obliges and why breaking one is more expensive than it looks.

## Rules

- Always brace the bodies of `if`, `else`, `for` (including `for…in` and `for…of`), `while`, and `do…while`, even when
  the body contains one statement. Use `else if` for chained conditions.

- Put each module in `packages/<name>`. Expose deliberate entrypoints with the `@knotkit/source` condition, in the
  export map of `packages/package.json`. That map is the one list of modules: the build, `check:capabilities`, and
  `check:packed` all read it.
- Put each benchmarked problem solution in `problems/<name>`. These packages are private, never published, and never
  built. They consume `knotkit/*` through public entrypoints and exist to measure real workloads against the shipped
  structures.
- Import a sibling module through its public entrypoint, `knotkit/<name>`, exactly as a caller does. Never reach into
  another module's source or build output with a relative path. A module imports modules in its own layer or below;
  `check:capabilities` reads the imports and fails on an upward import or a cycle.
- Before creating a package or problem, read the closest sibling and mirror it: manifest shape, file layout, injection
  and preset-table structure, test-support helpers, README sections, and documentation depth. Diverge only for a reason
  the code or README states. Mirroring documentation depth does not require a chart or a demo.
- Keep browser-compatible packages free of runtime-specific APIs unless their contract requires them. Avoid runtime
  dependencies when a small local implementation is clearer. `zod/mini` is the settled exception for parsing untrusted
  data, under the two rules below. The build inlines it into one chunk that only the `/wire` entrypoints reach, so
  `knotkit` installs with no dependencies; `check:packed` fails if the packed manifest declares one.
- Parse untrusted data; never validate it. A value that enters as `unknown` from outside the program — a JSON
  projection, a payload handed to `deserialize*`, a file, a process's output — is parsed by a `zod/mini` schema into its
  typed form, and the code after the parse works with that type. Import `zod/mini` only; the classic `zod` API and other
  schema libraries are banned. Hand-written shape checks (`typeof value === 'object'`, `'key' in value`, `isRecord`) are
  banned wherever such input is parsed. An argument check on a typed public API is not parsing and stays hand-written.
  Build schemas inside the function that needs them and memoize them in a module-level `let` with `??=`. When failures
  carry different error codes, parse in stages so each keeps its code.
- Ship a package's serialization from `src/wire.ts`, exported as the `./wire` subpath (`knotkit/<name>/wire`), never
  from `src/index.ts`. Only `src/wire.ts` and `src/serialization*` may import `zod/mini`, so a caller that never
  serializes never loads a parser. `knotkit/wire` is the exception: its main entrypoint is the wire format. The
  `wire-entrypoint`, `parser-boundary`, and `parse-unknown` rules in `oxlint-plugins/knotkit-vocabulary.mjs`, plus
  `check:capabilities`, enforce both rules. Those three names are lint rule ids, not importable modules; the plugin
  fails the import that would need them.
- Expose a stateful data structure as a factory function returning a documented interface, not a class. Keep state and
  helpers in closure scope, so the declaration emit carries the contract and nothing else, and so a factory stays a
  value that callers, tests, and deserializers can pass around.
- Give interchangeable implementations of one contract a serializable discriminant, such as `kind`. Dispatch on that
  discriminant rather than on `instanceof`, which does not survive serialization, realms, or duplicate bundle copies.
- Write every `kind` value in lowercase kebab-case, spelled out. No abbreviations: `struct-of-arrays`, not `soa`;
  `binary-priority-queue-min`, not `pq-binary-min`. A literature name keeps its published spelling, lowercased
  (`hyperloglog`, `minhash`, `sieve`, `s3-fifo`). Name the axis that actually discriminates the implementations — for
  two trie layouts that are both segmented, that axis is `uncompressed` against `compressed`, not `segment`.
- Export the closed enumeration beside every discriminated union: a frozen `*_KINDS` array of the `kind` values and a
  frozen `__*_LAYOUTS` record mapping each kind to its factory. A kind an agent can name but not construct from is half
  an answer; the table is what lets a caller sweep every layout without naming one, which is how property tests,
  benchmarks, and `problems/*` presets stay complete when a layout is added. The `__` prefix marks the table as a sweep
  surface, not the way to build one structure: a caller imports the named factory, and reaches for the table only to
  cover every layout. A new table joins the `no-underscore-dangle` allow list in `.oxlintrc.jsonc`.
- Keep the export plane and the discriminant plane in agreement. Every qualifier in an export name appears in the
  corresponding `kind`, and every kind is reachable from an export name a reader could guess. An abbreviation banned in
  a `kind` is banned in the export that returns it. A package with more than one kind exports no factory without its
  kind qualifier: a recommended default is stated in `*_KINDS` order, in the capability record, and in the module
  README's `Choose an implementation` section, never as an unqualified alias, because an alias is a second name for one
  kind and it pins the serialized `kind` behind a name that cannot follow a later layout.
- Give every module a `knotkit.capability.json` at its root, `packages/<name>/knotkit.capability.json`, following the
  schema in `contributing/design/capability-records.md`. Write `solves` in the caller's vocabulary, make `notFor` route
  somewhere for every entry, and write each `chooseWhen` as a predicate over facts the caller has — never "prefer",
  "consider", or "usually".
- Treat code as upstream of the capability record and the record as upstream of every routing document. Run
  `capabilities:build` whenever a capability record changes to regenerate `packages/capabilities.json`,
  `skills/knotkit-select/references/routing.md`, and the module lists in the root README and `packages/README.md`. CI
  runs `check:capabilities` to verify the records against the built exports and check every generated file for drift.
- Settle a name the tree has not used in `contributing/design/vocabulary.md`, in the same change that introduces it. A
  name settled locally and generalized later is already in someone's tarball by the time the second package needs it.
  The mechanically checkable half of that document is enforced by `oxlint-plugins/knotkit-vocabulary.mjs`; when a rule
  in the document becomes checkable, add it there and to the fixture set rather than leaving it to review.
- Declare every callable member of an exported interface as a `readonly` arrow property
  (`readonly push: (value: A) => void`), never method syntax. Method-syntax parameters compare bivariantly, which lets
  an implementation widen unsoundly through a union of layouts; arrow properties stay strictly contravariant under
  `strictFunctionTypes` and survive the destructuring that the factory-closure style invites.
- Throw only package-scoped subclasses of `knotkit/errors` from `src/`, carrying a code from that package's closed
  `*_ERROR_CODES` list. Never throw bare `Error`, `RangeError`, or `TypeError`; when a throw would guard an unreachable
  state, restructure the code so the state cannot occur instead.
- When multiple solvers consume the same constrained primitive, construct it at the input boundary with
  `Domain.make(value)`. Require that type in solver parameters and option fields. The constructor owns the package
  error. Keep bounds that depend on an instance, collection, or another argument with the operation that knows both
  values.
- Keep each validation rule in one module per package. Do not restate a bound, constant, or error message at a second
  call site; extract a shared internal assertion instead.
- Prefix a package's error constants and error classes with the package's own name, not with the name of the structure
  it ships: `knotkit/trie` throws `TrieParseError` carrying a code from `TRIE_ERROR_CODES`, even though the structure is
  a `SegmentedTrie`. Declare the per-category list (`*_INVALID_INPUT_ERROR_CODES`, `*_PARSE_ERROR_CODES`) as the
  canonical `as const` array and derive the aggregate `*_ERROR_CODES` from it, in that direction, whether the package
  has one category or several.
- Name serialization with `serialize*` and `deserialize*`. Add a format suffix only when a package ships more than one
  format, and leave the canonical format unsuffixed: `serializeScalarSketch` for binary, `serializeScalarSketchJson`
  beside it. Do not introduce a third verb — `parse`, `restore`, and `project` in this position all read as a different
  operation. `ParseError` stays the category name for a decode failure.
- Reserve `encode` and `decode` for an element codec's conversion to and from bytes; whole structures use `serialize*`
  and `deserialize*`. Shared binary-envelope primitives belong in `knotkit/wire`, which exports failure reasons rather
  than package error codes. Each consumer maps those reasons exhaustively to its own package-scoped parse errors.
- Declare a module's binary artifact once with `artifactFormat` from `knotkit/wire`, and reach the envelope only through
  it. The format owns the bytes check, the payload-version gate, the unknown-kind rule, and the write-error translation;
  a module that restates one of them will drift to a different code for the same condition. A module may still label one
  encoding step by passing the format's own code record to `mapWireSerializationError`, as heap does to say whether a
  key or a value codec failed. Tests change an artifact with `editArtifact` and sweep `wireConformanceRows`, never with
  an offset computed from the envelope layout.
- Expose emptiness as `readonly size: number` alone. Callers write `size === 0`; no container ships `isEmpty`.
- Reserve `snapshot()` for a read of current state. An operation that mints a new snapshot identity is
  `createSnapshot()`, because it mutates.
- Prefer the accessor name the neighbouring packages already use: `has`, `add`, `delete`, `size`, and lazy
  `elements()`/`values()`/`keys()`/`entries()`. No `get` prefix on an accessor. A deque qualifies its verbs by end
  (`pushBack`, `popFront`), never `shift`/`unshift`. A container walkable with `for…of` exposes `[Symbol.iterator]` as
  the same function as `values()` or `entries()`. Where a domain has a settled verb of its own, use it — `push`/`pop`
  for a heap, `set` for a keyed store, `update` for a sketch — rather than flattening every structure to one vocabulary.
- Document complexity, mutation, and failure behavior when consumers need them for correct use, including a `@throws`
  entry naming the error class and codes on every public function that can throw.
- Property-test every data structure with `fast-check` under `bun test`. Cover public invariants, reference-model
  equivalence, and generated operation sequences for stateful APIs. Keep explicit edge-case and regression tests. Take
  the layout sweep, the captured-error probe, the JSON round trip, the scripted random source, the benchmark sink and
  registrar, the artifact edit, the wire conformance rows, and the global replacement from `knotkit/testing` rather than
  copying a fourth version into the package under test.
- Give every module that ships a timed hot path a benchmark suite under `__tests__/bench`, registered through
  `benchmarkTest(test)` from `knotkit/testing` and run by the package's `bench` script under `bun test`, and document
  how to run it. Benchmark representative public workloads with deterministic inputs and a relevant baseline when one
  exists. Keep setup outside timed bodies and treat benchmarks as performance evidence, not correctness tests.
  `knotkit/errors` and `knotkit/testing` ship no timed hot path and carry `"bench": null` in their capability record.
  Document the per-module command as `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
  run from `packages/<name>`: the workspace `bench` script sweeps every module, so it cannot scope one.
- Follow the strict root TypeScript configuration and project references. Keep declaration emit valid.
- Use Bun for every tool: install, scripts, tests, benchmarks, and bundling. Node.js is a runtime the published package
  supports, not a tool of this repository. Use existing scripts. Keep shared configuration at the root and package
  configuration beside its owner.
- Keep library source (`packages/*/src`) runnable on every runtime. It compiles against ES2024 with no runtime type
  packages, so a Bun, Deno, Node.js, or DOM global fails to typecheck; reach a web-interoperable API such as
  `TextEncoder` through a narrow structural view of `globalThis`. Lint rejects the `Bun` and `Deno` globals and any
  `bun` import there.
- Treat `.mise.toml` as the Bun source of truth. Keep `packageManager` aligned with it.
- Keep hooks in `lefthook.yml` and staged checks in the root `lint-staged` configuration.
- Do not edit generated output, dependency directories, or lockfile sections by hand.
- Keep `packages/LICENSE` a copy of the root LICENSE and `packages/THIRD-PARTY-NOTICES.md` current with what the build
  inlines. Both are listed in `files`, so the npm tarball carries them. In `problems/*`, link the root LICENSE from the
  README instead of duplicating the file.
- The contributor module `knotkit/testing` keeps its own README and capability record. Omit it from consumer module
  lists, routing guides, and the documentation site.
- A module's canonical one-liner is the `oneLiner` of its capability record. `capabilities:build` writes it as the
  module's bullet in the root README and in `packages/README.md`, under the group `scripts/module-domains.ts` assigns,
  which also groups the docs site. Let the module README's opening paragraph expand it rather than restate it
  differently.
- Write a producer version from `KNOTKIT_PACKAGE_VERSION` in `knotkit/wire`, which is derived from the manifest. It is
  provenance: no decoder accepts or rejects a payload by it. Version a compatibility identity on its own, as
  `HASH_IDENTITY_VERSION` does, so a serialized artifact outlives the release that wrote it.
- Add a changeset for consumer-visible changes after `knotkit` is published. Every changeset names `knotkit`; open its
  summary with the module it changes.

See `CONTRIBUTING.md` for the package and problem checklists these rules compress.

## Design documents

`contributing/design/` holds the reasoning the rules above compress. Read the relevant one before a change that would
alter what an agent can predict about this tree.

- `agent-interface.md` — the five invariants, the layer tower, the disclosure ladder, and the anti-goals.
- `capability-records.md` — the schema and drift rules for `packages/*/knotkit.capability.json`.
- `vocabulary.md` — the closed set of verbs, accessors, kind spellings, and test grammar, and where a new word is
  settled.

Tier 0, the routing table, is generated from the capability records twice: the docs site's Choose a module page and
`skills/knotkit-select/references/routing.md`. Do not hand-write a third router. `skills/` holds harness-neutral skills
for agents using Knotkit in other repositories; `.agents/skills/` holds skills for agents changing Knotkit itself. Do
not mix the two audiences.

## Where documents go

- `apps/docs` is the one public documentation site. Do not create a top-level `docs/` directory.
- `contributing/design/` holds the reasoning behind the rules; `CONTRIBUTING.md` holds the checklists.
- `evidence/` holds recorded benchmark timings and figures that a claim links to. Evaluation captures are local data:
  `bun run evaluate` and `bun run bench:overhead` write under `evidence/evaluations/`, which Git ignores, and no record
  may cite an artifact Git does not track.
- `ROADMAP.md` holds known gaps, each with the trigger that would justify closing it.
- Write plans, research notes, brainstorms, and other working documents under `.notes/`, which Git ignores. They are not
  committed; anything worth keeping becomes a design document, a roadmap entry, a test, or code.

## Local skills

- Read `.agents/skills/typescript/SKILL.md` for exported APIs, package boundaries, unsafe values, declaration emit, or
  typecheck failures.
- Read `.agents/skills/testing/SKILL.md` when adding, changing, debugging, or reviewing tests.
- Apply both when a change affects TypeScript behavior and its verification.
- Read `.agents/skills/formal-verification/SKILL.md` when changing a data structure, layout, sketch, or eviction policy.

## Documentation site

`apps/docs` is a Starlight site, and it is the tier-0 public surface an agent arriving from outside this repository
reads first. It is a **separate Bun project**, not a workspace: it has its own `bun.lock`, TypeScript 5.x for TypeDoc,
and its own scripts. Root `bun run test` and `bun run typecheck` do not reach it.

- Pages are generated, not transcribed. `apps/docs/scripts/generate.ts` writes the module pages, the catalog, the
  TypeDoc stubs, the copied figures, and the benchmark JSON from `packages/*/knotkit.capability.json`, the export map,
  `evidence/benchmarks/results.json`, and the problem READMEs. `bun --bun run docs:check` fails when a committed
  generated page drifted. Only `modules/heap.mdx` and `modules/sorted-merge.mdx` are hand-written.
- The API reference is `starlight-typedoc` over `packages/*/src`, reached through the `@knotkit/source` condition. Never
  document a build artifact: a `.d.ts` under `build/` is a copy that can be stale.
- `llms.txt`, `llms-full.txt`, `llms-small.txt` come from `starlight-llms-txt`, and every page has a `.md` twin served
  by `apps/docs/src/pages/[...slug].md.ts`. A page outside `src/content/docs` is a page agents cannot see, which is why
  module pages are generated MDX rather than a dynamic route.
- An island imports the real module through generated `knotkit/*` aliases, and its arithmetic lives in a module
  `bun test` covers — `apps/docs/src/lib/demos.ts` for a module demo, `apps/docs/src/guides/<slug>.ts` for a guide demo
  — so `bun test` can hold it to the documented bound. A demo may report what it measured in the reader's browser; it
  must not introduce a number the repository cannot reproduce: pull a published figure from the README, the problem
  README, or `results.json`, and link the address.
- Treat `llms.txt`, the module pages, and the copy-prompt blocks as part of the agent interface: when a capability
  record changes, run `bun --bun run capabilities:build`, then `bun --bun run docs:build` from the root.
- Docs checks (`bun --bun run docs:check`, `cd apps/docs && bun run build && bun run scripts/check-links.ts`) must pass
  before handoff. The site's own suite is `cd apps/docs && bun test` and `bun run typecheck`.
- The deployed origin is written once, in `apps/docs/scripts/lib/site.ts` (or `DOCS_SITE_URL`), because every agent
  prompt contains absolute URLs to the Markdown twins.

## Verification

Run the narrowest relevant check while iterating. Before handing off code or configuration changes, run:

```bash
bun --bun run lint:ci
bun run check:unused
bun --bun run typecheck
bun --bun run test
bun --bun run build
```

The narrowest check for a change, so an agent does not run forty packages to prove one module:

| Change                                     | Run while iterating                                            | Gate                                 |
| ------------------------------------------ | -------------------------------------------------------------- | ------------------------------------ |
| One module's source or tests               | `cd packages && bun test --conditions=@knotkit/source <name>/` | `bun run test`, `typecheck`          |
| A capability record                        | `bun run capabilities:build && bun run check:capabilities`     | `check:capabilities`                 |
| A record `example`                         | `bun run check:record-examples`                                | `check:record-examples`              |
| A module README's `## Use` fence           | `bun run check:examples`                                       | `check:examples`, `docs:check`       |
| A public declaration or exported interface | `bun run typecheck`                                            | `typecheck`, and `test` for behavior |
| Export map, `files`, or packed manifest    | `bun run check:packed`                                         | `check:packed`                       |
| A vocabulary rule                          | `bun run check:vocabulary`                                     | `check:vocabulary`                   |
| A generated docs page or routing table     | `bun --bun run capabilities:build` then `bun run docs:check`   | `docs:check`                         |
| A TLA+ model or a structure's contract     | `bun run check:structures`                                     | `check:structures`                   |
| A Dafny proof in `verification/proofs`     | `bun run check:proofs`                                         | `check:proofs`                       |
| Documentation only                         | `bun run lint:ci`                                              | `lint:ci`                            |

For documentation-only changes, run `bun --bun run lint:ci` unless the documentation describes executable behavior that
needs another check.

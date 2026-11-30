# Capability records

A capability record is the one artifact an agent reads when it needs to know what a knotkit package does without opening
it. One record lives at the root of each module, at `packages/<name>/knotkit.capability.json`. A generated
`packages/capabilities.json` concatenates them and ships in the tarball, so a foreign repository reads a single file
from `node_modules/knotkit/capabilities.json`, at the version it installed.

Records exist because tier 0 of the disclosure ladder ([`agent-interface.md`](./agent-interface.md)) routes but does not
inform, and tier 2 — a package README — costs thousands of tokens to answer a question that has a fifty-token answer.
The record is the missing rung: machine-read, drift-checked, and small enough that a skill can inline the whole index.

> **Rollout status:** Landed. Every publishable package carries a record, `capabilities:build` writes the index, and
> `check:capabilities` runs in CI and inside `verify`. There is no exempt package and no interim workflow.

## Placement and lifecycle

- The record is checked in, never generated from prose, and matched by the `*/knotkit.capability.json` entry of the
  `files` array so it ships in the tarball. A consumer that has installed `knotkit` can read the record at
  `node_modules/knotkit/heap/knotkit.capability.json`.
- `bun --bun run capabilities:build` generates `packages/capabilities.json` and the selection skill's preinstall routing
  guide. `bun --bun run check:capabilities` fails when either file is stale or when a record disagrees with the package
  it describes.
- The drift check is not a lint of the JSON. It resolves the package's built entrypoint and asserts that every name in
  `factories[].name`, `kinds[].value`, and `errors.codes` exists in the emitted surface, and that every exported factory
  and error code appears in the record. A record cannot describe an export the package does not have, and a package
  cannot ship an export the record does not mention. Three closures make that mechanical rather than aspirational:
  - every value in every exported `*_KINDS` array is a `kinds[].value`, and the two sets are equal;
  - every `kinds[].factory` is an exported function, or a `prefix*` naming the exported functions that share it;
  - every factory a `__*_LAYOUTS` table constructs, and every export whose name carries the vocabulary's qualifier
    prefix, is a `factories[].name`.
- The index is `{ schemaVersion, package, version, modules }`: the one version every module shares appears once, beside
  the records, so a release bump cannot leave a record stale.
- The record is checked in; the index is not hand-edited. `check:capabilities` compares the committed index byte for
  byte against a fresh render, so a record edited without a rebuild fails rather than shipping a stale tier-1 answer.

## Schema

```jsonc
{
  "module": "knotkit/heap", // the address: import specifier, error `moduleName`, and record key
  "layer": "structure", // vocabulary | substrate | structure | policy
  "oneLiner": "…", // the canonical one-liner; both README module lists repeat it verbatim

  // What a caller would actually say they need, in the caller's words, not the library's.
  "solves": [
    "repeatedly take the smallest or largest item from a changing collection",
    "run Dijkstra or Prim with decrease-key",
    "keep a running top-k over a stream",
  ],

  // Near misses. Every entry routes somewhere, so a wrong arrival is still one hop from right.
  "notFor": [
    { "need": "sort a fixed array once", "use": "Array.prototype.sort" },
    { "need": "track connectivity between elements", "use": "knotkit/disjoint-set" },
  ],

  "factories": [
    {
      "name": "minPriorityQueue",
      "returns": "BinaryPriorityQueue",
      "kind": "binary-priority-queue-min",
      "summary": "Indexed binary min priority queue with decrease-key.",
      "since": "0.1.0", // when this factory appeared, not when the module did
      "complexity": { "push": "O(log n)", "pop": "O(log n)", "decreaseKey": "O(log n)", "peek": "O(1)" },
      "mutates": true,
      "throws": ["INVALID_ARITY"],
      "example": { "file": "__tests__/examples/minPriorityQueue.ts", "expected": [1, 2] }, // optional; executed
    },
  ],

  // One entry per member of the package's *_KINDS array. `chooseWhen` is a predicate, not advice.
  "kinds": [
    {
      "value": "binary-priority-queue-min",
      "factory": "minPriorityQueue", // an export, or "prefix*" for a two-axis family
      "chooseWhen": "pop dominates the operation mix, or the queue is small enough that cache locality does not decide",
      "cost": "2 comparisons per sift-down level, log2(n) levels",
    },
  ],

  // Invariant 4, made checkable: what the caller must inject for a result to be reproducible.
  "injects": [{ "what": "ordering", "as": "Order<T>", "from": "knotkit/heap" }],

  "serialization": {
    "entrypoint": "knotkit/heap/wire",
    "formats": ["binary", "json"],
    "functions": [
      "serializeHeap",
      "deserializeHeap",
      "serializePriorityQueue",
      "deserializePriorityQueue",
      "serializeHeapJson",
      "deserializeHeapJson",
      "serializePriorityQueueJson",
      "deserializePriorityQueueJson",
    ],
    "wireVersion": 1, // current canonical binary payload version; null when no binary format exists
    "stability": "schema-versioned",
  },

  "errors": {
    "classes": ["HeapInvalidInputError", "HeapParseError"],
    "codes": ["INVALID_ARITY", "…"],
  },

  "evidence": {
    "bench": "packages/heap/__tests__/bench",
    "evaluations": null, // null until the module publishes measured evidence
  },

  "since": "0.1.0",
}
```

### Field rules

- **`solves` is written in the caller's vocabulary.** "Count distinct visitors without storing them" belongs there;
  "HyperLogLog" does not. The library's own nouns are already searchable through `keywords`; `solves` exists to catch
  the agent that does not yet know the noun. Three to six entries; more means the package is doing two jobs.
- **`notFor` is mandatory and must route.** A record that lists no near misses is claiming its boundary is obvious,
  which it never is. Every entry names where the caller should go instead, including outside knotkit.
- **`chooseWhen` is a predicate over facts the caller has.** Sizes, operation mixes, key types, memory ceilings,
  serialization needs. Never "prefer", "consider", or "usually" — the check rejects those words, because a suggestion
  cannot be evaluated by the agent holding the caller's numbers.
- **A two-axis package names a factory by prefix.** `knotkit/scalar-sketch` ships four sketch families across four
  scalar domains, so one layout table cannot fit its sixteen factories (see [`vocabulary.md`](./vocabulary.md)). Its
  family kinds name one representative export and its scalar-domain kinds name a prefix such as `"uint64*"`; the check
  expands the prefix against the emitted surface, so the entry is still a claim about real exports and not a comment.
- **`complexity` keys are the interface's own member names.** An agent matching a record against a `.d.ts` should not
  have to translate.
- **`throws` lists codes, not classes.** The class is derivable from the category; the code is the branch an agent
  writes. An unqualified code must belong to this module's `errors.codes`; a failure the module delegates to a sibling
  is written with its address, `knotkit/distribution:INVALID_PARAMETER`, so the caller can still catch it without the
  record pretending the sibling's closed set is its own. The check resolves every delegate against the named module's
  record, so a stale address fails rather than reads well.
- **`since` is per factory.** The module-level `since` says when the module appeared; `factories[].since` says when that
  factory did, so a caller reading a new layout knows whether it predates their lockfile. Both are checked against the
  package version, and neither is an input to a decoder.
- **`example` is the record's executable edge.** A factory's `example` is `{ file, expected }`, where `file` is a path
  under the package's own `__tests__/examples/` and `expected` is the value that call produces. The check requires the
  file to exist; `check:record-examples` imports it, calls its default export twice, awaits both results, and compares
  them with each other and `expected`. This is the only field that turns a claim into a call a reader or an agent can
  run without leaving tier 1, which is why it is a path and not a snippet: a snippet in a JSON string is never
  typechecked, and this one is compiled by the package's own `tsconfig`.
- **`injects` is empty only for a package that is genuinely deterministic end to end.** An empty array is a claim, and
  the property suite is where it is defended.
- **`serialization` lists every public format and pair.** `binary` precedes `json`; the canonical binary pair is
  unsuffixed, and the inspectable projection carries the `Json` suffix. A package with multiple structure families, such
  as heap and priority queue, lists each pair. `wireVersion` is the current package payload version inside the shared
  envelope, not the envelope version or package SemVer. `entrypoint` names the `./wire` subpath the functions ship from;
  the main entrypoint must not export them, so a caller that never serializes never loads their zod/mini parsers.
- **`evidence.bench` names the module's benchmark directory, or is `null` when the module ships no timed hot path.**
  `knotkit/errors` and `knotkit/testing` ship none: the base error classes and the test helpers are not on a caller's
  hot path, so a suite would measure the harness rather than a structure. Every other record points at
  `packages/<name>/__tests__/bench`, which the check resolves as a real directory.

### Evaluations

An evaluation capture is local data. `bun run evaluate` and `bun run bench:overhead` write under
`evidence/evaluations/`, which Git ignores, so a record cites one only after its `claims.json` is committed: the check
rejects an artifact Git does not track. Every record currently carries `"evaluations": null`.

`evidence.evaluations` is `null` or an object with these required fields.

| Field            | Meaning                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `sourceRevision` | Git commit hash for the measured source and harness.                                                          |
| `harnessSha256`  | The manifest's 64-character lowercase SHA-256 digest of the evaluation harness.                               |
| `runtimes`       | Non-empty array of unique `{ runtime, environment }` entries for runtimes that produced measurements.         |
| `scope`          | The common dataset, seed, input sizes, repetitions, scalar kinds, and aggregation.                            |
| `measurements`   | Non-empty array with one row per measured family and runtime and at least one row for every declared runtime. |

Each `environment` has non-empty string fields `os`, `cpu`, `runtimeVersion`, `engine`, and `powerPolicy`.
`logicalCores` is a positive safe integer and `memoryBytes` is a positive safe integer or `null` if unavailable. When
the WebView artifact supplies a user agent for both the engine and runtime version, the published environment names
`WebKit` as the engine, uses the version from the `AppleWebKit/` token, and records
`runtimeVersionSource: "user-agent"`. The artifact retains the full user agent.

`scope` requires string `dataset` and `seed`, positive safe integer `inputSize`, `batchSize`, `accuracyRepetitions`, and
`measuredRepetitions`, and a non-empty `scalarKinds` array of strings. `measuredRepetitions` describes timing.
`batchSize` also gives the number of Count-Min accuracy queries per repetition. A schema v3 snapshot uses
`aggregation: "maximum-across-repetitions-overlaps-and-scalar-kinds"` and `accuracyRepetitions: 32`. The retained schema
v2 snapshot uses `aggregation: "maximum-across-scalar-kinds"` and `accuracyRepetitions: 1`. Scalar-sketch publishes
after both runtimes pass full verification from a clean checkout. A local report can record missing runtime coverage
with `unmeasuredRuntimes`.

Each measurement requires string `family`, `runtime`, `configuration`, and `workload`. Its `runtime` selects the
environment above. `metric` is one of `false-positive-rate`, `relative-error`, `normalized-overestimate`, or
`absolute-error`. `measured` is the maximum observed value across the dimensions named by `scope.aggregation` in that
runtime. `targetMaximum` is the case's predeclared acceptance threshold. Both are finite nonnegative numbers, in
`[0, 1]` for a false-positive rate. Retain and report measurements that exceed their targets. `sampleSize` is a positive
safe integer counting all accuracy queries or estimates per scalar case. `artifact` is a repository-relative
`claims.json` file under `evidence/evaluations/` whose parent directory is named for `sourceRevision`. Together,
`family` and `runtime` identify the row in that artifact. Each family names a kind declared by a factory in the record.
A false-positive rate carries integer `falsePositives` and `absentQueries` for the draw that produced the maximum. The
quotient equals `measured`. In v2, the Bloom `sampleSize` equals that denominator. Its one-estimate rows carry
`observation: "single-sample"`.

Every v3 measurement adds these fields.

| Field             | Rule                                                                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `repetitions`     | Equals `scope.accuracyRepetitions`. Each repetition uses a fresh sketch or pair and a disjoint input window under the declared sketch seed.                                                                                                                                    |
| `median`          | Median of all draw errors across repetitions, overlap ratios where applicable, and scalar kinds for that runtime. It is finite and lies between zero and `measured` inclusive.                                                                                                 |
| `worstRepetition` | Object with `scalarKind` from `scope.scalarKinds`, zero-based `index` below `repetitions`, and `offset` equal to `index * scope.inputSize`. MinHash also requires `overlap` from the measured Jaccard values.                                                                  |
| `overlaps`        | Required only for MinHash. An ordered array of three `{ leftSize, rightSize, shared, jaccard }` objects describing exact ratios 0.25, 0.5, and 0.75. The sizes and intersection are positive integers, the shared count fits both sets, and the union equals one input window. |

For v3, `sampleSize` equals `repetitions` times the number of queries or estimates per repetition. That is
`absentQueries` for Bloom, `scope.batchSize` for Count-Min, one estimate for HyperLogLog, and one estimate per overlap
for MinHash. Bloom's absent queries start at offset `10000 + index * absentQueries` for each repetition, outside the
insert windows. The Bloom median uses per-window false-positive rates. The Count-Min median uses per-window maximum
normalized overestimates. Raw records retain `drawErrors` in repetition order, with MinHash's ratios in the listed order
within each repetition. The MinHash pair starts empty in each window and grows to cover the three ratios. The report
validates and recomputes each raw summary from those draws. It also reports accuracy wall time separately from timing
samples and bundling.

Regenerate the scalar-sketch record from a verified snapshot with
`bun scripts/capabilities.mjs publish-evaluation evidence/evaluations/scalar-sketch/<version>/<revision>/claims.json`,
then run `bun --bun run capabilities:build`, and commit that artifact with the record. The publisher reads measurements
from `claims.json` and provenance and scope from `manifest.json`. When a record already names a revision, the publisher
requires that revision unless the caller passes `--replace-revision` to publish a new verified snapshot. An optional
revision after that flag must match the artifact's revision. The checker compares every family and runtime row with its
claim and checks the revision, scope, and provenance against the manifest. The report and raw records retain per-case
results and the manifest records their digests. Model-derived claims use the term _estimate_ and state the model's scope
wherever they are documented. `evaluations` names published evidence. The
[solver vocabulary](./vocabulary.md#submodular-maximization-vocabulary) uses `oracleCalls` for the number of
marginal-gain computations.

## Relationship to other artifacts

| Artifact                          | Source of truth for              | Derived from the record?                   |
| --------------------------------- | -------------------------------- | ------------------------------------------ |
| README module lists               | the one-liner, grouped by domain | yes — generated, and checked for staleness |
| README `Choose an implementation` | the prose case for each layout   | no — the record compresses it              |
| `packages/capabilities.json`      | the tier-1 aggregate             | yes — generated, and checked for staleness |
| Docs site Choose a module page    | the routing table                | yes — generated by the docs build          |
| Skill's preinstall guide          | what to choose before install    | yes — generated, and checked for staleness |
| `*_KINDS`, `__*_LAYOUTS`          | the closed variant set           | no — the record is checked against them    |

**Code is upstream of the record, and the record is upstream of every routing document.** The generated index ships with
the package. `knotkit-select` reads the installed index for factories, layout predicates, serialization, and error
codes. Its preinstall guide includes the package version, module names, one-liners, use cases, and near misses from the
same records.

No router is hand-written. The docs site's Choose a module page lists every `solves` entry, and the preinstall guide
lists `solves` and `notFor`, so a module is routed the moment its record lands. CI checks that every `notFor` route in a
record that names a `knotkit/*` module resolves to a record.

The remaining gap is honest and named: a generated router routes only as well as the records' `solves` and `notFor`
entries, and no check catches a poorly worded one. A wrong route is fixed in one record, and every router follows.

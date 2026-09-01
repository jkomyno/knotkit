---
title: 'Binary Serialization for the Supported Stateful Packages - Plan'
type: feat
date: 2026-08-31
topic: binary-serialization
artifact_contract: ce-unified-plan/v1
artifact_readiness: implementation-ready
deepened: 2026-08-31
product_contract_source: ce-plan-bootstrap
execution: code
---

# Binary Serialization for the Supported Stateful Packages - Plan

## Goal Capsule

- **Objective:** Someone storing one of the four container structures or a scalar sketch in IndexedDB, a file, or a
  `postMessage` payload keeps it at a fraction of today's byte cost and restores it without a schema on hand — a
  structure over a generic element type still needs its element codec re-supplied at restore, per R7 — and still gets an
  inspectable JSON form when a human or a foreign pipeline has to read it.
- **Means:** Add a shared `@knotkit/wire` envelope at L1 and a canonical binary format in each stateful package, rename
  the object projection to `serialize*Json`, and qualify the caller's `JSON.stringify` path for V8's documented fast
  path (KTD1, KTD4, KTD10, KTD12).
- **Authority:** `AGENTS.md` and `docs/design/` outrank this plan on naming, error, layout, and record rules. Where a
  benchmark and this plan disagree, the benchmark is right.
- **Stop conditions:** Stop and ask if the shared envelope would force a change to a package's documented round-trip
  contract, or if the 15% JSON target is still unreached after every lever in U9 is applied and measured.
- **Execution profile:** code.

---

## Product Contract

### Summary

Give `@knotkit/disjoint-set`, `@knotkit/heap`, `@knotkit/snapshot-set`, and `@knotkit/trie` a canonical binary wire
format behind one shared envelope, keep their existing object projection under a `Json` suffix, and make that projection
measurably faster to stringify and parse. `@knotkit/scalar-sketch` already has binary and moves onto the shared envelope
last, without gating the rest.

### Problem Frame

Four of the five stateful packages ship a serializer that produces an inert plain object. That object is convenient — it
survives `structuredClone` and `JSON.stringify`, and a human can read it — but it is the only persistence the packages
offer, and it is expensive in exactly the two dimensions a browser cares about. A disjoint set over 100k elements
becomes a JSON array of 100k labels, where the same labels fit in a `Uint16Array` when the set count allows. A trie
stores every repeated segment string once per entry rather than once per artifact, and stores every key path in full
rather than once per node.

`@knotkit/scalar-sketch` already proved the other half of the answer: a little-endian header with magic, a wire version,
kind tags, and checked payload lengths, validated before allocation, with the JSON form retained beside it as a
deliberate projection rather than a replacement. That decision is recorded as KTD8 of the reducible-scalar-sketches
plan. What is missing is the generalization — four packages that need the same envelope, and no shared place to put it.

The JSON side has a separate problem: there is no serialization benchmark anywhere in the tree, so no claim about it can
be checked. Invariant 5 of `docs/design/agent-interface.md` says a claim has an address. Today the JSON path has none.

### Key Decisions

- `@knotkit/prng` is not serialized (session-settled: user-directed — chosen over adding generator-state accessors:
  generator state is not container state, and reading it back would need new public API on a package this work does not
  otherwise touch). Governs R1.
- Breaking renames are taken now rather than avoided (session-settled: user-directed — chosen over suffixing binary and
  leaving today's names in place: the tree is unpublished, so the unsuffixed-canonical rule in `AGENTS.md` can be
  honored before a tarball fixes the wrong spelling). Governs R9.

### Requirements

**Binary format**

- R1. `@knotkit/disjoint-set`, `@knotkit/heap`, `@knotkit/snapshot-set`, and `@knotkit/trie` each export a binary
  `serialize*`/`deserialize*` pair over `Uint8Array`.
- R2. A binary round trip restores a structure equal to the source under that package's already-documented round-trip
  contract.
- R3. A binary artifact identifies its producing package from its own bytes, with no schema supplied by the caller.
- R4. A foreign, truncated, spliced, or overlapping-section buffer fails with a package-scoped `ParseError` carrying a
  code that names the violated rule. Structural closure detects any splice that disturbs length, geometry, alignment,
  padding, or a derived count; a same-length section swap that preserves all of them is detectable only through the R21
  integrity section.
- R5. Decoding validates the envelope, the section geometry, and every derived count before allocating mutable state,
  and rejects a buffer whose length can change during that validation.
- R6. A binary artifact is at most half the byte size of the same structure's JSON projection on every benchmarked
  workload, where JSON size is the UTF-8 byte length of `JSON.stringify` applied to the projection. Every bench row and
  README ratio uses that same comparator.
- R7. A structure over a generic element type round-trips through a caller-supplied element codec.
- R8. An artifact carrying a section an older reader does not know still decodes; one carrying a payload version the
  reader does not know fails with a code distinct from the corruption codes.
- R16. An element codec is injective under the structure's own equality relation. The codecs `@knotkit/wire` ships are
  proven injective; a caller-supplied codec that is not voids the round-trip contract, and that is stated where the
  codec is accepted.
- R17. Every package and layout has a committed golden binary fixture, asserted byte-equal, so a change to emitted bytes
  fails rather than round-tripping happily.
- R20. Decode work is bounded for every package against a declared budget, not only for the trie.
- R21. `@knotkit/wire` ships an optional integrity section: a checksum over the payload, written behind an opt-in
  serialize option, verified whenever present, and rejected with a named code on mismatch. It defends bytes at rest
  against accidental corruption, not crafted buffers, and costs nothing when absent.

**JSON projection**

- R9. Each of the four containers keeps its object projection, exported as `serialize*Json`/`deserialize*Json`.
- R10. The object projection stays structured-clone-safe and `JSON.stringify`-safe for element types that are themselves
  safe.
- R11. The measured operation is what a caller actually pays: projection plus `JSON.stringify` on the way out,
  `JSON.parse` plus rehydration on the way in. Each direction runs at least 15% faster than the recorded pre-change
  baseline on every package's named benchmark case.
- R18. Calling a binary deserializer with a plain object, or a JSON deserializer with a `Uint8Array`, fails with a code
  that names the rename rather than a generic shape code.
- R19. Any change to a projection's emitted shape bumps that package's `SERIALIZED_SCHEMA_VERSION` in the same change.

**Evidence and consistency**

- R12. Every size and speed claim in this work resolves to a named benchmark case, recorded in an artifact no later unit
  rewrites.
- R13. Names the tree has not used are settled in `docs/design/vocabulary.md` in the change that introduces them.
- R14. New decode failures are added to each package's `*_PARSE_ERROR_CODES` array, from which `*_ERROR_CODES` is
  derived, and a test proves the shared spellings did not drift between packages.
- R15. Each package's README `Save and restore` section, `docs/CHOOSING.md`, and `docs/design/capability-records.md`
  describe both formats.

### Success Criteria

- A caller can persist and restore every layout in every `*_LAYOUTS` table through the binary path without naming a
  layout, by sweeping the table.
- The size ratio of binary to JSON is published per package as a named benchmark row, not as prose.
- The 15% JSON figure reproduces on both V8 and JavaScriptCore, with a relative margin of error under 2%, against a
  stated engine version.
- `bun --bun run verify` passes at the end of every code unit, and `bun --bun run check:packed` at the end of the units
  the Verification Contract names for it.

### Scope Boundaries

- Compression is out. A caller who wants it composes `CompressionStream`, which is a browser built-in and would make the
  API async.
- Streaming and incremental encoding are out. Every artifact is produced and consumed whole.
- Cross-language readers are out. The format is documented, but no non-TypeScript decoder ships.
- `@knotkit/prng` is out per the Key Decision above.
- `@knotkit/sampling` and `@knotkit/evolution` are out. Their state is mostly injected functions, which no wire format
  can carry.
- `@knotkit/hash` is out. It ships one serialization format, so the unsuffixed-canonical rule leaves
  `serializeHashIdentity` correct as spelled.
- `problems/*` are unaffected. None of `min-cut`, `mst`, or `tsp` imports a serializer.

#### Deferred to Follow-Up Work

- Succinct trie encodings (LOUDS, balanced parentheses). KTD7 records where this work stops and why the middle option
  was taken instead.
- Serializable PRNG generator state, which needs state accessors on `splitmix32` and `xoroshiro128StarStar` plus a
  `kind` spelling correction, and is its own change.
- An opt-in `CompressionStream` wrapper, if a caller ever asks for one.

### Open Questions

- Whether 15% is reachable on a package whose projection is already fast-path-eligible. Deferred — U3 answers it by
  measuring, and U9 publishes the delta either way.
- Whether `packages/*/knotkit.capability.json` exists by the time U11 runs. Deferred — U11 branches on presence; the
  records are owned by the in-flight agent-interface plan, not by this one.
- Whether iteration order is contractually preserved when a trie artifact is restored into the other layout. Deferred to
  U7, which decides it and states it in the README either way.

### Sources

- `packages/scalar-sketch/src/serialization/binary.ts` — the header, tag-to-kind converters, the
  reserved-bytes-must-be-zero rule, and the validate-before-allocate ordering this work generalizes.
- `packages/scalar-sketch/src/serialization.ts` — an eleven-line pure re-export facade over a format split. This, not
  heap's family router, is the facade template.
- `packages/scalar-sketch/src/internal/compatibility.ts` — `SUPPORTED_VERSION_TRANSITIONS`, which types its version
  fields by symbol and short-circuits before the table is read. U10 corrects this.
- `packages/heap/src/serialization/support.ts` — `assertSerializedHeapInvariant`, reused unchanged on the binary path.
- `packages/heap/__tests__/bench/bench-support.ts` and `random-array.ts` — the existing shared benchmark-setup
  precedent.
- `packages/snapshot-set/src/serialization.ts` — the cross-value `HISTORY_ORDER_VIOLATION` check that per-value
  validation does not imply.
- `scripts/verify-packed-packages.mjs` and `.github/workflows/ci.yaml` — the packed-package gate a new publishable
  package must satisfy, and the path filter that must learn about `@knotkit/wire`.
- [V8: JSON.stringify more than twice as fast](https://v8.dev/blog/json-stringify) — the fast-path entry conditions and
  hidden-class express lane KTD12 targets.
- [V8: Improving DataView performance](https://v8.dev/blog/dataview) and
  [Elements kinds](https://v8.dev/blog/elements-kinds) — `DataView` now beats a `Uint8Array` shim; packed-SMI arrays are
  the fastest elements kind.
- [Arrow versioning](https://arrow.apache.org/docs/format/Versioning.html) — the format-version vs library-version split
  KTD5 copies.
- [PNG](https://www.w3.org/TR/png-3/) — per-chunk lengths as the mechanism that makes unknown content skippable, which
  KTD6 adopts as a section directory.
- [CWE-130](https://cwe.mitre.org/data/definitions/130.html) — the length-field inconsistency class KTD8 defends
  against.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One shared L1 substrate package, `@knotkit/wire`.** Four packages need the same envelope, alignment,
  string-table, and bounds logic. The decisive reason is not review cost: five copies of a bounds check over untrusted
  input are five independently drifting security surfaces, and KTD8's thesis is that the check ordering _is_ the
  security property. Extending `@knotkit/errors` is rejected because byte primitives give the failure-vocabulary package
  a second, unrelated responsibility that every consumer of the error classes would then import. `@knotkit/wire` must
  never grow an eagerly evaluated module-scope table, or every container pays for it at load.
- KTD2. **`@knotkit/wire` never names an error code.** It exports a closed `WIRE_FAILURE_REASONS` array — its own
  vocabulary of reasons, on a different plane from any package's codes — and every entry point takes one exhaustive
  `Record<WireFailureReason, (detail) => KnotkitError>`. A package maps reason to its own code, so a new reason in wire
  is a type error in all five consumers rather than a silent fallback. This does not mirror `assertElements`: wire's
  guards run before allocation and must return derived counts, aligned views, and section offsets, so they are
  value-returning functions, not assertion signatures. Assertion signatures also do not narrow through `readonly` arrow
  properties, which `AGENTS.md` requires on exported interfaces.
- KTD3. **Binary encodes the same logical payload the JSON projection encodes.** Neither `disjoint-set` nor `trie` has
  an internal-state bridge, and inventing one would change their round-trip contracts — `disjoint-set` is canonical by
  design and does not preserve representatives; `trie` restores by replay and preserves iteration order because of it.
  Binary is a re-encoding, not a semantic change. The claim holds only for injective codecs, which is why R16 exists.
  Governs R2.
- KTD4. **A per-package four-byte magic, then a fixed little-endian prefix.** The magic identifies the producing
  package, so cross-package rejection needs no central table; a one-byte `kind` tag in the shared envelope would make
  `@knotkit/wire` enumerate L2 kinds, which is the runtime registry `docs/design/agent-interface.md` forbids, and would
  make a one-byte namespace a globally allocated resource with no allocator. `kind` moves into the package header, where
  the owning package defines it. A package that previously shipped a different binary format takes a new magic for the
  envelope generation, so an older artifact fails at the first gate with an unambiguous code instead of depending on
  field-offset accidents. Little-endian because zero-copy typed-array views are impossible otherwise and every target
  platform is little-endian.
- KTD5. **Envelope version and per-kind payload version are separate, and neither is the npm version.** The envelope
  changes for the family and should almost never change; a payload schema changes for one package. Coupling them would
  make a trie node-encoding change bump the heap's payload version, which the independent-publishing model exists to
  prevent. A producer SemVer is carried as provenance in the package header, so a corruption report can name the library
  version that wrote the bytes — provenance is never part of the acceptance predicate.
- KTD6. **A section directory, not a feature-flag word.** The payload opens with a directory of `tag`, `offset`, and
  `length` per section, reconciled against the declared payload length before anything is read. Unknown sections become
  skippable by construction, which is what makes an additive change safe for an older reader; a feature bit cannot
  deliver that, because a reader that does not know where the added bytes are cannot find the next section, which
  re-creates the very failure the flag was meant to prevent. The directory also supplies KTD8's count derivation and
  gives an optional integrity section somewhere to live. Governs R8.
- KTD7. **Terseness stops at right-sized fixed-width integers, delta-encoded sorted runs, a per-artifact string table,
  and a parent-pointer node table for the trie.** No varints in inner loops, no StreamVByte, no succinct tries. Varint
  decode is a branch-per-byte loop that JavaScript cannot vectorize and that measures three to four times slower than
  fixed-width in compiled languages; StreamVByte's advantage is a SIMD shuffle pure TypeScript cannot reach. The trie's
  node table is the middle option a size-conscious reviewer will ask about: a string table deduplicates segment bytes
  but not key paths, so without it the dominant term stays the sum of key depths rather than the number of distinct
  nodes. One row per node — parent index, segment index, has-value — emitted in first-visit order preserves replay
  restore and iteration order exactly, and `parentIndex < currentIndex` doubles as a free cycle guard.
- KTD8. **No mandatory checksum; structural closure instead, with an optional integrity section.** The checks that carry
  the weight are free and exhaustive: header plus payload length equals `byteLength`, section offsets strictly increase
  and partition the payload without overlap, every count is derived from a section byte length and cross-checked against
  a declared count, every padding and reserved byte reads as zero, and every package budgets decode work. A checksum is
  worthless against a crafted buffer because an attacker recomputes it, but that argument does not survive against
  accidental corruption of a file on disk, which the Goal Capsule explicitly names — so an optional integrity section is
  available under KTD6 and costs nothing when absent. U12 builds that section — a CRC-32 over the payload behind an
  opt-in serialize option, its tag settled in U1 — and R4's spliced-buffer rejection is scoped accordingly: structural
  closure catches any splice that disturbs a declared quantity, and the integrity section is the defense for a
  same-length swap that preserves them all. Wire artifacts are otherwise unauthenticated by design: parse success proves
  structural consistency, never provenance, so a caller whose bytes cross an untrusted storage or messaging boundary
  establishes authenticity outside the format, and U11 states that in the wire README. Governs R5, R21.
- KTD9. **Eight-byte section alignment, with a copy-to-aligned fallback, and views are never retained.** Constructing a
  typed array throws `RangeError` when the byte offset is not a multiple of the element size, and that offset is
  relative to the underlying `ArrayBuffer`, so a caller's `bytes.subarray(3)` breaks every zero-copy view. Scalars are
  read through `DataView` with a literal `true`; bulk runs take a typed-array view when aligned and copy when not. A
  zero-copy view is read-through during decode only and is never retained as a restored structure's backing storage, or
  a later write to the caller's buffer would silently mutate the structure. Resizable and growable buffers are rejected
  outright, because a length that can change between validation and materialization defeats the ordering that KTD8 calls
  the security property.
- KTD10. **Canonical binary takes the unsuffixed name; the object projection becomes `serialize*Json`**
  (session-settled: user-directed — chosen over suffixing binary and keeping today's names: the `AGENTS.md` rule leaves
  the canonical format unsuffixed, and the repository is unpublished so the correction is free now and permanent later).
  Instantiates the Key Decision governing R9.
- KTD11. **A generic element type is carried by a caller-supplied `ElementCodec<T>`, and the codec must be injective.**
  This mirrors the comparator-blind contract `@knotkit/heap` already documents: the payload carries layout, and the
  caller re-supplies behavior at restore. Injectivity is the load-bearing law, not round-trip identity — two distinct
  elements that encode to identical bytes silently merge on restore, dropping `size` and `setCount` and changing
  connectivity with nothing thrown. `@knotkit/wire` ships codecs only for element types whose encoding is unambiguous,
  and never infers a codec, because inferring one would hide the injection. Codecs must be pure: decode materializes
  into a staging array before any structure is constructed, so a codec that throws mid-decode leaves no half-built
  structure. Governs R7, R16.
- KTD12. **The JSON speedup targets the whole cost a caller pays, and the benchmark measures that.** The packages return
  plain objects, so `JSON.stringify` runs in the caller's code, not in `serialize*Json` — timing the projection alone
  would credit the package for engine work it does not perform and would leave most of the levers inapplicable. The
  timed body is therefore projection plus `JSON.stringify` outbound, and `JSON.parse` plus rehydration inbound. Outbound
  levers: emit every key unconditionally in one object literal so consecutive objects share a hidden class and V8's
  express lane applies, prefer flat packed-SMI number arrays, drop any reachable `toJSON` hook, never pass `space`, and
  replace public-iterator traversal and `Array.from` with indexed loops over backing storage. Inbound lever: single-pass
  validation — `disjoint-set` and `trie` currently walk the element array more than once between shape validation and
  `assertElements`. A hand-rolled string builder is rejected outright: it forfeits V8's segmented output buffers, SIMD
  escape scanning, and Dragonbox number formatting. Governs R11.
- KTD13. **`@knotkit/scalar-sketch` migrates onto the shared envelope last, and does not gate the plan.** Two envelopes
  in a tree whose thesis is that reading one package predicts the rest is a real coherence cost, but it is a
  one-paragraph cost if deferred and a rewrite of the tree's most compatibility-constrained module if taken. Nothing in
  U2 through U9 or U11 depends on it. The Definition of Done is branchable accordingly.
- KTD14. **The byte-level fixed-point property is asserted over canonicalized inputs only.** A non-canonical NaN bit
  pattern decodes to a JavaScript `NaN` and re-encodes canonically, and `-0` is collapsed by every SameValueZero-keyed
  structure and by `JSON.stringify` while surviving a float64 codec. Stating the qualification up front is what keeps
  the property tests from being weakened later when generated input finds it.
- KTD15. **The rename gets two tripwires.** A binary deserializer handed a plain object carrying `schemaVersion`, and a
  JSON deserializer handed a `Uint8Array`, each fail with a code naming the rename. Without them,
  `JSON.stringify(serializeDisjointSet(set))` on a `Uint8Array` yields a plausible numeric-keyed object that writes
  successfully and only fails at restore — a write-succeeds, read-fails data-loss shape. Governs R18.

### High-Level Technical Design

The dependency tower gains one L1 package. Nothing above L1 changes shape.

```mermaid
flowchart TB
  errors["@knotkit/errors"]
  hash["@knotkit/hash"]
  wire["@knotkit/wire (new, L1)"]
  ds["@knotkit/disjoint-set"]
  heap["@knotkit/heap"]
  ss["@knotkit/snapshot-set"]
  trie["@knotkit/trie"]
  sketch["@knotkit/scalar-sketch"]
  wire --> errors
  hash --> errors
  ds --> wire
  ds --> errors
  heap --> wire
  heap --> errors
  ss --> wire
  ss --> errors
  trie --> wire
  trie --> errors
  sketch --> wire
  sketch --> hash
```

The artifact is a fixed prefix, a package header, a section directory, and the sections it describes. Directional
layout, not a byte-level specification:

| Region            | Contents                                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Prefix            | Package magic, envelope version, payload version, header bytes, payload bytes. `header + payload === byteLength`           |
| Package header    | `kind`, producer SemVer as provenance, per-kind metadata, padded to 8 bytes                                                |
| Section directory | Section count, then `tag`, `offset`, `length` per section                                                                  |
| Sections          | Each 8-byte aligned, offsets strictly increasing, together partitioning the payload with no overlap and no gap but padding |

Decode is a gate sequence, and the order is the security property: nothing allocates until every declared quantity has
been reconciled against the buffer, and the last gate is the only one that runs after allocation.

```mermaid
flowchart TB
  A[Reject resizable or shared buffer] --> B{Package magic matches?}
  B -->|no| X[ParseError INVALID_MAGIC]
  B -->|yes| C{Envelope and payload version known?}
  C -->|no| Y[ParseError UNSUPPORTED_PAYLOAD_VERSION]
  C -->|yes| D{header + payload equals byteLength?}
  D -->|no| W[ParseError TRUNCATED_PAYLOAD]
  D -->|yes| E{Directory partitions payload, no overlap?}
  E -->|no| V[ParseError INVALID_SECTION_GEOMETRY]
  E -->|yes| F{Padding and reserved bytes zero?}
  F -->|no| U[ParseError NONZERO_PADDING]
  F -->|yes| G{Sections 8-byte aligned?}
  G -->|no| T[ParseError MISALIGNED_SECTION]
  G -->|yes| H{Derived counts match declared, within budget?}
  H -->|no| S[ParseError INVALID_STATE]
  H -->|yes| I[Decode elements into a staging array]
  I --> J{Values pass isElement, no duplicates?}
  J -->|no| R[ParseError INVALID_CODEC_RESULT]
  J -->|yes| K[Construct the structure]
```

The error boundary is the plan's top design risk, so it is drawn rather than described. `@knotkit/wire` detects a reason
and never names a code; the package supplies the mapping and owns the class.

```mermaid
flowchart TB
  P["@knotkit/trie supplies a factory record"] --> Q["wire guard detects a failure reason"]
  Q --> R["the factory builds a TrieParseError"]
  R --> S["caller catches a TRIE_PARSE_ERROR_CODES code"]
```

### Assumptions

- The four container packages' existing round-trip contracts are correct as documented and are not being revisited;
  binary inherits them verbatim, subject to R16.
- Element counts stay below `Number.MAX_SAFE_INTEGER`, so no wire field needs 64-bit reads and `getBigUint64` is avoided
  entirely.
- `@knotkit/wire` mirrors `packages/trie` for test and bench configuration, not `packages/errors`, which is the only L1
  package with no benchmarks.

### Sequencing

Units are presented in execution order. U-IDs are stable and are not renumbered, so the numbering is not sequential.

- Phase 1 — foundations: U1, U2, U12.
- Phase 2 — measurable baseline: U13, U3.
- Phase 3 — per-package binary: U4, U5, U6, U7, U8.
- Phase 4 — JSON path: U9.
- Phase 5 — coherence and documentation: U10, U11.

---

## Implementation Units

| U-ID | Title                                  | Key files                                              | Depends on |
| ---- | -------------------------------------- | ------------------------------------------------------ | ---------- |
| U1   | Settle the wire vocabulary             | `docs/design/vocabulary.md`, `AGENTS.md`               | —          |
| U2   | `@knotkit/wire` skeleton and errors    | `packages/wire/`, root `tsconfig.json`, `ci.yaml`      | U1         |
| U12  | `@knotkit/wire` envelope and guards    | `packages/wire/src/`                                   | U2         |
| U13  | Facade split, no behavior change       | `packages/*/src/serialization/`                        | U1         |
| U3   | JSON baseline benchmarks               | `vitest.config.base.ts`, `packages/*/__tests__/bench/` | U13        |
| U4   | Binary for `@knotkit/disjoint-set`     | `packages/disjoint-set/src/serialization/binary.ts`    | U12, U3    |
| U5   | Binary for `@knotkit/heap`             | `packages/heap/src/serialization/binary.ts`            | U12, U3    |
| U6   | Binary for `@knotkit/snapshot-set`     | `packages/snapshot-set/src/serialization/binary.ts`    | U12, U3    |
| U7   | Binary for `@knotkit/trie`             | `packages/trie/src/serialization/binary.ts`            | U12, U3    |
| U8   | Cross-package sweep and drift checks   | `packages/*/__tests__/unit/layouts.test.ts`            | U4–U7      |
| U9   | JSON fast-path qualification           | `packages/*/src/serialization/json.ts`                 | U3, U8     |
| U10  | `@knotkit/scalar-sketch` envelope move | `packages/scalar-sketch/src/serialization/binary.ts`   | U12        |
| U11  | Documentation and records              | `packages/*/README.md`, `docs/CHOOSING.md`             | U4–U10     |

### U1. Settle the wire vocabulary

- **Goal:** Add every word this work introduces to the closed vocabulary, and resolve two module-name collisions, before
  any code uses them.
- **Requirements:** R13.
- **Dependencies:** none.
- **Files:** `docs/design/vocabulary.md`, `docs/design/agent-interface.md`, `AGENTS.md`.
- **Approach:**
  1. Add `encode`/`decode` to the verb table, meaning the conversion of one element to and from bytes, with
     `serialize`/`deserialize` reserved for a whole structure. Record the displaced spellings — `toBytes`, `pack`,
     `unpack`, `marshal`, `read`, `write` — in the "Never spelled" column.
  2. Settle `wire` as the package and module word for the envelope layer, and `envelope` for the fixed prefix.
  3. Resolve the module collisions the format split creates. `serialization/binary.ts` and `serialization/json.ts` are
     the format modules in every package; `@knotkit/heap`'s existing per-family modules move to
     `serialization/families/`, so `binary.ts` never sits beside `binary-heap.ts`. `support.ts` means the
     capture-and-restore bridge in every package, so heap's existing payload guards move with the family modules rather
     than keeping the name for a second meaning.
  4. Settle the shared parse-code spellings: `INVALID_MAGIC`, `UNSUPPORTED_ENVELOPE_VERSION`,
     `UNSUPPORTED_PAYLOAD_VERSION`, `INVALID_SECTION_GEOMETRY`, `NONZERO_PADDING`, `MISALIGNED_SECTION`,
     `TRUNCATED_PAYLOAD`, `INVALID_CODEC_RESULT`, `DECODE_BUDGET_EXCEEDED`, `UNSTABLE_BUFFER`, `WRONG_FORMAT`,
     `INTEGRITY_MISMATCH`.
  5. Settle `WIRE_FAILURE_REASONS` as a distinct plane from those codes: wire names reasons, packages name codes, and
     the two lists are related by a mapping the package owns.
  6. Add the `@knotkit/wire` row to the L1 substrate line of the tower in `docs/design/agent-interface.md`, extend the
     sentence naming what L1 owns so it includes a wire vocabulary, and add the matching rules to `AGENTS.md`.
- **Patterns to follow:** the existing verb table rows and the "Settling a new word" procedure in
  `docs/design/vocabulary.md`.
- **Test expectation:** none — this unit settles names and changes no behavior.
- **Verification:** `bun --bun run lint:ci` passes, and every name used in later units appears in the vocabulary tables.

### U2. `@knotkit/wire` skeleton and error surface

- **Goal:** Land a complete, publishable, empty-but-valid package so the packed-package gate stays green while the
  format is built.
- **Requirements:** R14.
- **Dependencies:** U1.
- **Files:** `packages/wire/package.json`, `packages/wire/tsconfig.json`, `packages/wire/tsconfig.build.json`,
  `packages/wire/tsdown.config.mts`, `packages/wire/vitest.config.ts`, `packages/wire/LICENSE`,
  `packages/wire/README.md`, `packages/wire/src/index.ts`, `packages/wire/src/errors.ts`,
  `packages/wire/__tests__/unit/errors.test.ts`, root `tsconfig.json`, `.github/workflows/ci.yaml`.
- **Approach:**
  1. Copy the manifest, tsconfig pair, `tsdown.config.mts`, and `vitest.config.ts` from `packages/trie` — the
     two-project shape with `bench` and `bench:watch` scripts, not `packages/errors`, which has no benchmarks.
  2. Declare `WIRE_INVALID_INPUT_ERROR_CODES` as the canonical `as const` array, derive `WIRE_ERROR_CODES` from it, and
     export `WIRE_FAILURE_REASONS` beside them as a separate plane.
  3. Export only the error and reason surface from `src/index.ts` at this point. The package is complete and shippable
     with nothing else in it.
  4. Add `{ "path": "packages/wire" }` to the root `tsconfig.json` references.
  5. Add `packages/wire` to the scalar-sketch runtime job's path filter in `.github/workflows/ci.yaml`, since that job
     will otherwise skip on a wire-only change once U10 lands.
  6. Run `bun install` so the workspace resolves the new package.
  7. Create `packages/wire/knotkit.capability.json` and list it in `files` if sibling packages carry records by then;
     otherwise leave it to U11, which owns the conditional.
- **Patterns to follow:** `packages/trie/package.json` and `packages/trie/vitest.config.ts` verbatim, adjusted for name
  and description.
- **Execution note:** this is mostly packaging; prove it with `bun --bun run check:packed`, which packs every package
  and typechecks a consumer importing all of them, rather than with unit coverage.
- **Test scenarios:**
  - `WIRE_ERROR_CODES` equals the derivation of the per-category array, and both are frozen.
  - `WIRE_FAILURE_REASONS` is frozen and disjoint from `WIRE_ERROR_CODES`.
  - A `WireInvalidInputError` carries a code from the closed list and is an instance of the shared `KnotkitError` base.
- **Verification:** `bun --bun run verify` and `bun --bun run check:packed` both pass with the new package in the
  workspace.

### U12. `@knotkit/wire` envelope, primitives, guards, string table, and codecs

- **Goal:** Ship the format machinery the four containers share.
- **Requirements:** R3, R4, R5, R7, R8, R16, R20, R21.
- **Dependencies:** U2.
- **Files:** `packages/wire/src/envelope.ts`, `packages/wire/src/primitives.ts`, `packages/wire/src/string-table.ts`,
  `packages/wire/src/guards.ts`, `packages/wire/src/element-codec.ts`, `packages/wire/src/index.ts`,
  `packages/wire/__tests__/unit/envelope.test.ts`, `packages/wire/__tests__/unit/envelope.props.test.ts`,
  `packages/wire/__tests__/unit/guards.test.ts`, `packages/wire/__tests__/unit/string-table.test.ts`,
  `packages/wire/__tests__/unit/string-table.props.test.ts`, `packages/wire/__tests__/unit/element-codec.props.test.ts`,
  `packages/wire/__tests__/bench/wire.bench.ts`.
- **Approach:**
  1. `envelope.ts` writes and reads the KTD4 prefix, the package header frame, and the KTD6 section directory.
  2. `primitives.ts` exports the width chooser and the matching run writer and reader as named exports, so U4, U6, and
     U7 do not each re-derive width selection; plus the delta-and-prefix-sum pair and the aligned-view-or-copy helper
     from KTD9.
  3. `guards.ts` holds the KTD8 checks — length equality, directory geometry, zero padding, alignment, count derivation
     cross-checked against declared counts, a decode budget, and the resizable-buffer rejection — each taking the
     exhaustive factory record from KTD2.
  4. `string-table.ts` builds one contiguous UTF-8 blob with an offset array. Decode resolves each segment by slicing
     the blob at its stored byte offsets and decoding the slice with a fatal-mode `TextDecoder`, so malformed UTF-8
     raises a named code rather than silently becoming replacement characters — a single decode of the whole blob cannot
     recover per-segment boundaries once any segment is multi-byte. The all-ASCII flag, when set, admits a single-call
     fast path, since byte offsets are then character offsets. On decode, the table's own metadata is reconciled like
     every other declared quantity: an offset array that is non-monotone or exceeds the blob length is rejected, and
     when the ASCII flag is set the decoded string's length must equal the blob's byte length or the artifact is
     rejected.
  5. `element-codec.ts` declares `ElementCodec<T>` as `readonly` arrow properties, ships codecs only for unambiguous
     element types, and exports the shared decode-run helper that applies a codec `count` times into a staging array and
     raises `INVALID_CODEC_RESULT` with the offending index. A codec's `decode` reports the byte count it consumed; the
     run helper advances by that count and rejects a zero-length element, an element overrunning its section, and a run
     whose total consumption disagrees with the section length.
  6. An integrity section per R21: a CRC-32 over the payload, written behind an opt-in serialize option under a tag
     settled in U1, verified whenever present, rejected with the integrity code on mismatch.
- **Patterns to follow:** `packages/errors/src/index.ts` for the factory-parameter shape;
  `packages/scalar-sketch/src/serialization/support.ts` for the dense-array and unsigned-integer guards and its
  reserved-bytes-must-be-zero rule.
- **Execution note:** write the handwritten envelope edge vectors before the generated round-trip properties, following
  KTD9 of the scalar-sketch plan.
- **Test scenarios:**
  - A prefix and directory written by `envelope.ts` read back with every field equal, across several section counts.
  - A buffer whose declared header plus payload is one byte short of `byteLength` raises the truncation code, and one
    byte long raises it too.
  - A directory whose two sections designate overlapping in-bounds ranges raises the geometry code.
  - A directory whose sections leave an unaccounted gap raises the geometry code.
  - A flipped byte in an inter-section alignment pad raises the non-zero-padding code.
  - A section at an offset that is not a multiple of eight raises the misalignment code.
  - A declared count of `0xFFFFFFFF` in a section whose byte length admits four elements raises before any allocation.
  - A declared count that disagrees with the section length divided by the element width raises even when both are
    individually in range.
  - A declared element count beyond the decode budget raises without materializing.
  - A `Uint8Array` over a resizable `ArrayBuffer` is rejected with the unstable-buffer code; so is one over a
    `SharedArrayBuffer`.
  - An aligned run returns a typed-array view over the source buffer; the same run at an odd byte offset returns equal
    values through the copy path.
  - After a decode that took a view, mutating the source buffer leaves previously read values unchanged, proving views
    are not retained.
  - A string table round-trips segments containing repeats, an empty string, and an astral-plane character, with the
    ASCII flag clear; pure-ASCII input sets the flag and returns identical results.
  - An unpaired surrogate in a table entry is rejected with a named code rather than silently replaced by the
    replacement character.
  - A table whose ASCII flag is set over multi-byte UTF-8 content is rejected with a named code.
  - A table whose offset array is non-monotone or exceeds the blob length is rejected with a named code.
  - A table blob containing malformed UTF-8 bytes is rejected with a named code rather than decoded to replacement
    characters.
  - Property: for any array of strings, building and reading a table yields the input array.
  - Property: for any shipped codec, encode-then-decode is the identity over canonicalized inputs.
  - Property: for any shipped codec, distinct values never produce equal bytes — injectivity, the direction R16 depends
    on.
  - A codec whose `decode` throws propagates that error and leaves no partially built staging array observable.
  - A codec run whose decodes under-consume or over-consume the section raises before any structure is constructed.
  - An artifact written with the integrity option, with one payload byte flipped, is rejected with the integrity code;
    the same artifact without the section decodes, which is the documented trade.
  - A guard invoked with a factory record throws exactly the error that record produced, and never a wire error.
  - An artifact carrying an unknown section tag decodes successfully and ignores that section.
- **Verification:** `bun --bun run verify` and `bun --bun run check:packed` pass, and the injectivity property holds for
  every shipped codec.

### U13. Facade split with no behavior change

- **Goal:** Move each container's serializer into the `serialization/` directory shape before anything measures or
  optimizes it, so the baseline and the optimization target share a module graph.
- **Requirements:** R9.
- **Dependencies:** U1.
- **Files:** `packages/disjoint-set/src/serialization.ts`, `packages/disjoint-set/src/serialization/json.ts`,
  `packages/disjoint-set/src/serialization/support.ts`, `packages/heap/src/serialization.ts`,
  `packages/heap/src/serialization/json.ts`, `packages/heap/src/serialization/families/`,
  `packages/snapshot-set/src/serialization.ts`, `packages/snapshot-set/src/serialization/json.ts`,
  `packages/snapshot-set/src/serialization/support.ts`, `packages/trie/src/serialization.ts`,
  `packages/trie/src/serialization/json.ts`, `packages/trie/src/serialization/support.ts`, and each package's
  `src/index.ts`.
- **Approach:**
  1. Reduce each `src/serialization.ts` to a pure re-export facade, following
     `packages/scalar-sketch/src/serialization.ts` rather than heap's family router.
  2. Move today's logic into `serialization/json.ts` unchanged, and extract the capture step both formats will share
     into `serialization/support.ts`.
  3. Move heap's existing family modules and payload guards into `serialization/families/` per U1's settlement.
  4. Apply the `Json` rename from KTD10 here, so U3 measures the final names.
  5. Change nothing observable: same shapes, same codes, same schema version.
- **Patterns to follow:** `packages/scalar-sketch/src/serialization.ts`, the eleven-line facade.
- **Execution note:** this is a pure move; the proof is that every existing test passes untouched except for import
  paths and the renamed symbols.
- **Test scenarios:**
  - Every existing serialization test in all four packages passes with only symbol and import-path edits.
  - The emitted declaration surface after the move differs from before only by the renamed symbols.
- **Verification:** `bun --bun run verify` and `bun --bun run check:exports` pass, and no test assertion changed.

### U3. JSON baseline benchmarks

- **Goal:** Record the pre-optimization cost of the full caller-visible JSON path, in an artifact later units do not
  rewrite.
- **Requirements:** R11, R12.
- **Dependencies:** U13.
- **Files:** `vitest.config.base.ts`, `.mise.toml`, `packages/disjoint-set/__tests__/bench/serialization.bench.ts`,
  `packages/heap/__tests__/bench/serialization.bench.ts`,
  `packages/snapshot-set/__tests__/bench/serialization.bench.ts`,
  `packages/trie/__tests__/bench/serialization.bench.ts`,
  `packages/scalar-sketch/__tests__/bench/serialization.bench.ts`, `docs/evaluations/serialization/baseline.json`, and
  the manifests of `packages/disjoint-set`, `packages/snapshot-set`, `packages/trie`, and `packages/scalar-sketch`.
- **Approach:**
  1. Export a new `baseBenchmarkConfig` from `vitest.config.base.ts` and merge it into each package's `benchmark` key.
     Raising warmup and sample time inside `baseTestConfig` would place them at the test level, where Vitest ignores
     them — every margin-of-error claim in this plan depends on getting this right.
  2. Add one bench file per package timing the whole operation a caller pays for: projection plus `JSON.stringify`
     outbound, `JSON.parse` plus rehydration inbound, per KTD12.
  3. Sweep every layout through the package's `*_LAYOUTS` table rather than naming a layout, at two or three sizes.
  4. Build inputs from a seeded `@knotkit/prng` source inside setup, outside the timed body, using several distinct
     inputs so the engine cannot specialize on one shape, and accumulate a value from each result into a module sink so
     dead-code elimination cannot remove the work. Only `@knotkit/heap` declares `@knotkit/prng` today, so add it as a
     devDependency to the other four manifests and re-run `bun install`, per the workspace-dependency rule in
     `AGENTS.md`.
  5. Record each package's figures separately, one package at a time. The root `bench` script runs the workspaces in
     parallel and is a smoke check only — never the source of a recorded number, because five packages contending for
     CPU cannot hold the margin of error under 2%.
  6. Pin a Node version in `.mise.toml` as the designated V8 runner, add a `bench:v8` script to each benchmarked package
     running the same Vitest bench project under Node, and run each baseline on both engines — the success criteria bind
     V8, which Bun's JavaScriptCore runtime cannot measure.
  7. Record the numbers, both engine versions, and the observed margin of error in
     `docs/evaluations/serialization/baseline.json`, which no later unit edits. A number recorded only in a bench file
     that U9 rewrites is not an address.
- **Patterns to follow:** `packages/heap/__tests__/bench/bench-support.ts` and `random-array.ts` for shared seeded
  setup; the `name (axis = value)` describe grammar in `docs/design/vocabulary.md`.
- **Execution note:** run each package's baseline in its own process and confirm it reproduces before recording it — a
  baseline measured under inline-cache pollution invalidates every later claim.
- **Test scenarios:** none — this unit adds benchmarks and a recorded artifact. Correctness of the swept layouts is
  already covered by each package's existing suite.
- **Verification:** `bun --bun run --filter @knotkit/<package> bench` completes for each of the five packages, every
  case reports a margin of error under 2%, and the recorded baseline reproduces on a second run.

### U4. Binary for `@knotkit/disjoint-set`

- **Goal:** Add a canonical binary format for every disjoint-set layout.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7, R14, R16, R17, R18, R20.
- **Dependencies:** U12, U3.
- **Files:** `packages/disjoint-set/package.json`, `packages/disjoint-set/src/serialization.ts`,
  `packages/disjoint-set/src/serialization/binary.ts`, `packages/disjoint-set/src/serialization/support.ts`,
  `packages/disjoint-set/src/errors.ts`, `packages/disjoint-set/__tests__/unit/serialization.test.ts`,
  `packages/disjoint-set/__tests__/unit/serialization.props.test.ts` (create),
  `packages/disjoint-set/__tests__/fixtures/golden/`, `packages/disjoint-set/__tests__/bench/serialization.bench.ts`.
- **Approach:**
  1. Encode an element section plus a label run whose width is right-sized against the set count, using the shared width
     chooser from U12.
  2. Carry an explicit element count in the package header and require the count times the width to equal the label
     section length exactly. Without a second quantity to reconcile, the `indexed` layout — which omits the element
     section — has no defense against a label run truncated to a multiple of the width with the length field adjusted.
  3. Store the label run as plain fixed-width integers right-sized against the set count, using the shared width
     chooser. The run is dense from zero in first-appearance order but revisits earlier labels whenever a later element
     joins an earlier set, so it is not sorted, and KTD7 admits delta encoding for sorted runs only — the ascending
     per-value histories in U6 are where deltas apply.
  4. Take an `ElementCodec<T>` for the growable layouts; `indexed` needs none.
  5. Decide and state what restoring an `indexed` artifact through a growable factory means — synthesizing elements zero
     through n minus one, or a coded rejection — since today's restore skips indexed element validation whenever a
     `create` override is supplied.
  6. Add the new codes to `DISJOINT_SET_PARSE_ERROR_CODES`, keeping the derivation direction `AGENTS.md` requires, and
     add the size rows to the bench file.
- **Patterns to follow:** `packages/scalar-sketch/src/serialization.ts` for the facade;
  `packages/scalar-sketch/src/serialization/binary.ts` for validate-before-allocate ordering.
- **Test scenarios:**
  - Round trip through binary for each layout in `GROWABLE_DISJOINT_SET_LAYOUTS` plus `indexed`, asserting `size`,
    `setCount`, element order, and the full connectivity relation.
  - Golden fixture per layout asserted byte-equal, so a refactor that changes emitted bytes fails.
  - A set whose element count exceeds 255 and one that exceeds 65535 both round-trip, exercising width selection at each
    boundary.
  - An empty set, an all-singletons set, and a fully united set all round-trip.
  - A label run truncated at an element boundary with the payload length rewritten to match is rejected, proving the
    declared count does the work.
  - Binary output is smaller than the `Json` output at every benchmarked size, asserted in the bench rows rather than
    the unit suite.
  - A codec that maps two distinct elements to identical bytes raises rather than silently merging the sets.
  - A codec whose `decode` throws propagates that error with no structure constructed.
  - A codec whose `decode` returns a value failing `isElement` raises the invalid-codec-result code naming the index.
  - A `Uint8Array` produced by `@knotkit/trie` fails on the magic.
  - `deserializeDisjointSet` handed a plain object with a schema version fails with the rename code;
    `deserializeDisjointSetJson` handed a `Uint8Array` does likewise.
  - The numeric-keyed object produced by `JSON.stringify` of a binary artifact is rejected rather than mistaken for a
    projection.
  - Property: for any element and union sequence, binary round trip preserves the partition.
  - Property: serialize, deserialize, serialize is a byte-level fixed point over canonicalized inputs.
- **Verification:** `bun --bun run verify` passes, golden fixtures match, and the U8 sweep covers every table entry.

### U5. Binary for `@knotkit/heap`

- **Goal:** Add binary for the binary-heap, k-heap, and priority-queue families, preserving the comparator-blind
  contract.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7, R14, R16, R17, R18, R20.
- **Dependencies:** U12, U3.
- **Files:** `packages/heap/package.json`, `packages/heap/src/serialization.ts`,
  `packages/heap/src/serialization/binary.ts`, `packages/heap/src/serialization/support.ts`,
  `packages/heap/src/errors.ts`, `packages/heap/__tests__/unit/serialization.test.ts`,
  `packages/heap/__tests__/unit/serialization.props.test.ts`, `packages/heap/__tests__/fixtures/golden/`,
  `packages/heap/__tests__/bench/serialization.bench.ts`.
- **Approach:**
  1. Add one binary module beside the family modules U13 moved to `serialization/families/`; the family split survives
     the format split.
  2. Carry `kind` and `arity` in the package header; carry nodes as a single codec-encoded run in exact internal order,
     since restore is faithful and never reheapifies.
  3. Encode a priority queue as two parallel runs, keys and values, each through its own codec.
  4. Run `assertSerializedHeapInvariant` on the binary path after materialization. The invariant walk is prefix-closed,
     so a truncated node run is still a valid heap — the declared count is what rejects it, and the invariant walk is
     what rejects a reordered one.
  5. Run duplicate-value detection on decoded values, not encoded bytes; a byte-level check is a different equivalence
     relation from the SameValueZero the structure uses.
  6. Apply a decode budget to the node count, since the invariant walk invokes caller-supplied `order` once per node.
- **Patterns to follow:** the existing `assertSerializedHeapInvariant` and `assertSerializedEntryInvariant`, reused
  unchanged.
- **Test scenarios:**
  - Round trip through binary for every heap and priority-queue layout, asserting the node array is identical in order,
    not merely heap-equivalent.
  - Golden fixture per layout asserted byte-equal.
  - A k-heap round-trips at arity 2, at 4, and at the largest value `isSafeArity` accepts; an out-of-range arity raises
    the invalid-arity code.
  - A node run violating the heap invariant under the supplied order raises `HEAP_INVARIANT_VIOLATION` on the binary
    path.
  - A node run truncated to a shorter still-valid heap, with the count field made consistent, is rejected by the
    bytes-consumed reconciliation.
  - A priority queue whose keys are decoded through the value codec raises rather than restoring a transposed queue.
  - A priority queue with duplicate decoded values raises the duplicate-value code, matching the JSON path.
  - An empty heap and a single-element heap both round-trip.
  - A node count beyond the decode budget raises without invoking `order`.
  - A heap payload decoded by a priority-queue deserializer fails on the package header `kind`.
  - Both rename tripwires raise, as in U4.
  - Property: for any push sequence, binary round trip then repeated `pop` yields the same order as the source.
  - Property: serialize, deserialize, serialize is a byte-level fixed point over canonicalized inputs.
- **Verification:** `bun --bun run verify` passes, and popping to exhaustion after a round trip matches the source for
  every layout.

### U6. Binary for `@knotkit/snapshot-set`

- **Goal:** Add binary for the snapshot set, preserving snapshot identity and version exactly.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7, R14, R16, R17, R18, R20.
- **Dependencies:** U12, U3.
- **Files:** `packages/snapshot-set/package.json`, `packages/snapshot-set/src/layouts.ts` (create),
  `packages/snapshot-set/src/index.ts`, `packages/snapshot-set/src/serialization.ts`,
  `packages/snapshot-set/src/serialization/binary.ts`, `packages/snapshot-set/src/serialization/support.ts`,
  `packages/snapshot-set/src/errors.ts`, `packages/snapshot-set/__tests__/unit/serialization.test.ts`,
  `packages/snapshot-set/__tests__/unit/serialization.props.test.ts` (create),
  `packages/snapshot-set/__tests__/fixtures/golden/`, `packages/snapshot-set/__tests__/bench/serialization.bench.ts`.
- **Approach:**
  1. Reuse the existing internal-state bridge rather than adding one; this package is already state-exact.
  2. Encode values through a codec, then the per-value toggle histories as a concatenated run with a parallel run of
     per-value lengths. Each history is ascending, so delta-encode it and right-size the delta width against the
     version.
  3. Carry `version` and the minted snapshot identity list in the package header.
  4. Run the existing cross-value `HISTORY_ORDER_VIOLATION` check after materialization, as a named requirement rather
     than an implied one. Per-value delta encoding enforces the within-value rule only; the by-registry-index rule that
     the registered-count binary search depends on is not implied by it, and skipping it returns a set whose `valuesAt`
     answers are wrong with no error raised.
  5. Run duplicate detection on decoded values with the existing SameValueZero pass, so zero and negative zero —
     distinct as float64 bytes, identical to the registry — cannot desynchronize value-to-history pairing.
  6. Keep recomputing `size` from history parity rather than trusting a declared size, and budget total toggle entries.
  7. Add a frozen `SNAPSHOT_SET_LAYOUTS` record beside `SNAPSHOT_SET_KINDS`, mirroring the sibling packages' layout
     tables, so the U8 sweep and the success criteria's `*_LAYOUTS` iteration are executable for this package.
- **Patterns to follow:** the existing history and snapshot invariant checks, reused after materialization.
- **Test scenarios:**
  - Round trip preserves `version`, every minted snapshot identity, and membership as observed through each snapshot.
  - Golden fixture asserted byte-equal.
  - A set with no snapshots, and one where every value toggled at every version, both round-trip.
  - A payload whose per-value delta runs are each individually ascending but whose first-toggle versions are not
    increasing by registry index raises `HISTORY_ORDER_VIOLATION`; `valuesAt` is asserted on the accepted side of that
    boundary.
  - A payload carrying both zero and negative zero as values is rejected by the decoded-value duplicate pass rather than
    silently collapsed.
  - A snapshot identity greater than the carried version raises the snapshot-exceeds-version code.
  - A per-value length run whose sum disagrees with the history section length raises before allocation.
  - A toggle-entry count beyond the decode budget raises without materializing.
  - Binary output is smaller than `Json` at every benchmarked size, with the largest margin on long histories.
  - Both rename tripwires raise.
  - Property: for any add, delete, and `createSnapshot` sequence, binary round trip preserves membership under every
    minted snapshot.
  - Property: byte-level fixed point over canonicalized inputs.
- **Verification:** `bun --bun run verify` passes, and a restored set answers identically to the source for every
  snapshot identity it minted.

### U7. Binary for `@knotkit/trie`

- **Goal:** Add binary for both segmented-trie layouts, using a string table and a parent-pointer node table.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7, R14, R16, R17, R18, R20.
- **Dependencies:** U12, U3.
- **Files:** `packages/trie/package.json`, `packages/trie/src/serialization.ts`,
  `packages/trie/src/serialization/binary.ts`, `packages/trie/src/serialization/support.ts`,
  `packages/trie/src/errors.ts`, `packages/trie/__tests__/unit/serialization.test.ts`,
  `packages/trie/__tests__/unit/serialization.props.test.ts` (create), `packages/trie/__tests__/fixtures/golden/`,
  `packages/trie/__tests__/bench/serialization.bench.ts`.
- **Approach:**
  1. Build one string table over every distinct segment, then a node table with one row per distinct node — parent
     index, segment index, has-value — emitted in first-visit order, plus a parallel value run. This is KTD7's middle
     option: it collapses the sum of key depths to the number of distinct nodes while preserving replay restore, because
     emitting nodes in first-visit order reproduces the insertion order the module documents.
  2. Enforce that a parent index is strictly less than the current row, which bounds the table to a forest and doubles
     as a cycle guard.
  3. Run duplicate-key detection on resolved segment strings after table lookup, never on index runs. A hostile table
     with duplicate entries makes two distinct index sequences denote the same key, which an index-level check would
     miss.
  4. Apply the decode budget to node count and total table bytes materialized.
  5. Decide whether iteration order is contractually preserved when an artifact is restored into the other layout, and
     state the answer in the README either way.
- **Patterns to follow:** the existing duplicate-key detection, moved to `support.ts` by U13 and shared by both formats.
- **Test scenarios:**
  - Round trip through binary for both layouts, asserting entry values and full iteration order.
  - Golden fixture per layout asserted byte-equal.
  - A trie whose keys share long prefixes round-trips, and its binary output is smaller than `Json` by a margin recorded
    in the bench — the case the node table exists for.
  - An empty trie, a trie with a single empty segment list, and a trie with one empty-string segment all round-trip.
  - Keys containing non-ASCII and astral-plane characters round-trip; an unpaired surrogate is rejected with a named
    code rather than silently becoming the replacement character.
  - A string table containing duplicate entries, referenced by two distinct index runs resolving to the same key, raises
    `DUPLICATE_KEY`.
  - A parent index greater than or equal to the current row raises before values are decoded.
  - A segment index outside the table length raises before the value is decoded.
  - A node count beyond the budget raises without materializing entries.
  - Both rename tripwires raise.
  - Property: for any set of key paths and values, binary round trip yields identical `entries()` output including
    order.
  - Property: an artifact serialized from one layout and restored into the other yields equal entries, and order matches
    or does not per the decision in step 5.
- **Verification:** `bun --bun run verify` passes, and `entries()` after a round trip matches the source sequence
  exactly for both layouts.

### U8. Cross-package sweep and drift checks

- **Goal:** Prove every layout survives a round trip without any test naming a layout, and prove the shared spellings
  and the error boundary did not drift.
- **Requirements:** R1, R2, R12, R14.
- **Dependencies:** U4, U5, U6, U7.
- **Files:** `packages/disjoint-set/__tests__/unit/layouts.test.ts`, `packages/heap/__tests__/unit/layouts.test.ts`,
  `packages/snapshot-set/__tests__/unit/layouts.test.ts`, `packages/trie/__tests__/unit/layouts.test.ts`.
- **Approach:**
  1. Extend each package's existing layouts test so iterating `*_LAYOUTS` also exercises the binary round trip, which
     enrolls any future layout automatically.
  2. Assert the package header's `kind` decodes back to the exact kind the factory reports, so the mapping cannot drift
     from the kinds array.
  3. Assert each package's `*_PARSE_ERROR_CODES` is a superset of the shared spelling list settled in U1. The codes are
     declared per package by design, so nothing else links them at compile time.
  4. Assert a guard failure originating inside `@knotkit/wire` reaches a caller of the package's public deserializer as
     that package's own error class and code — the end-to-end proof of KTD2, which U12 can only test from the inside.
  5. Load each layout's committed golden fixture inside the same sweep loop, fail when a table entry has no fixture, and
     assert byte equality there — round trips alone still pass when serializer and deserializer drift together, so this
     is what enrolls a future layout in the R17 pin automatically.
- **Patterns to follow:** the existing `layouts.test.ts` assertions that table keys equal the `*_KINDS` array and that
  the table is frozen.
- **Test scenarios:**
  - For every kind in every `*_KINDS` array, a structure built through the layout table round-trips through binary.
  - For every kind, the package header's kind field decodes back to that exact kind string.
  - Every cross-package artifact pairing fails on the magic.
  - A kind added to a `*_KINDS` array without a header mapping fails the test rather than serializing as an existing
    kind.
  - A misspelled shared parse code in any package fails the superset assertion.
  - A truncated artifact passed to each package's public deserializer raises that package's `ParseError` subclass, never
    a wire error.
  - A kind present in a `*_LAYOUTS` table without a committed golden fixture fails the sweep, and each fixture matches
    its layout's emitted bytes exactly.
- **Verification:** `bun --bun run verify` passes, and adding a placeholder kind locally causes the sweep to fail before
  it is removed.

### U9. JSON fast-path qualification

- **Goal:** Reach the 15% target on the full caller-visible JSON path, measured against the U3 baseline.
- **Requirements:** R10, R11, R12, R19.
- **Dependencies:** U3, U8. U9 and U10 both touch `@knotkit/scalar-sketch` but own disjoint modules — `json.ts` here,
  `binary.ts` there — so neither orders the other.
- **Files:** `packages/disjoint-set/src/serialization/json.ts`, `packages/heap/src/serialization/json.ts`,
  `packages/snapshot-set/src/serialization/json.ts`, `packages/trie/src/serialization/json.ts`,
  `packages/scalar-sketch/src/serialization/json.ts`, each package's `serialization.bench.ts`, and each package's
  schema-version constant.
- **Approach:**
  1. Emit every key of every projection object unconditionally in one object literal so consecutive elements share a
     hidden class; an absent value becomes an explicit null rather than an omitted key.
  2. Replace public-iterator traversal and `Array.from` with a preallocated array filled by an indexed loop over backing
     storage, keeping number arrays packed and hole-free.
  3. Remove any `toJSON` hook reachable from a projection object, and confirm no projection carries a getter or proxy.
  4. Make deserialization single-pass. `disjoint-set` and `trie` currently walk the element array more than once between
     shape validation and `assertElements`; this is the only named inbound lever, and R11 demands 15% in both
     directions.
  5. Bump `SERIALIZED_SCHEMA_VERSION` to 2 in every package whose emitted shape changes, in the same change. Explicit
     nulls and any parallel-array reshape both alter persisted bytes, and an old and a new artifact both claiming
     version 1 is a mixed-deployment mis-parse.
  6. Re-run the U3 cases and record the delta per package and direction, with engine version and margin of error, in
     each README `Performance` section.
- **Patterns to follow:** the key ordering already fixed in `packages/scalar-sketch/src/serialization/json.ts`, which
  stays canonical.
- **Execution note:** measure after each lever rather than after all of them, so a lever that costs speed is caught
  rather than averaged away. Run the two sides in separate processes.
- **Test scenarios:**
  - Every existing JSON round-trip test in all five packages passes.
  - Key order of each changed projection is pinned by an explicit assertion, since KTD12 makes it load-bearing.
  - An artifact produced by the pre-U9 serializer, committed as a fixture, is either accepted with identical results or
    rejected with the unsupported-schema-version code; silent acceptance with different results fails the suite.
  - A projection with an absent optional value carries an explicit null and round-trips to the same absent state.
  - A null reaching a validator that previously tested presence via an array check produces a coded error rather than
    passing a truthiness check.
  - A projection object survives `structuredClone` and returns equal on deserialize.
- **Verification:** every package's named benchmark case shows at least 15% improvement in both directions with a margin
  of error under 2%, reproduced on V8 and JavaScriptCore. Where a package falls short, the measured delta and the reason
  are recorded in its README `Performance` section rather than the target being restated.

### U10. `@knotkit/scalar-sketch` envelope move

- **Goal:** Put the one package that already had binary onto the shared envelope, without pretending the existing
  compatibility machinery does something it does not.
- **Requirements:** R3, R5, R8, R12, R17.
- **Dependencies:** U12. Sequenced last; nothing else depends on it.
- **Files:** `packages/scalar-sketch/package.json`, `packages/scalar-sketch/src/serialization/binary.ts`,
  `packages/scalar-sketch/src/serialization/support.ts`, `packages/scalar-sketch/src/version.ts`,
  `packages/scalar-sketch/src/internal/compatibility.ts`, `packages/scalar-sketch/__tests__/unit/serialization.test.ts`,
  `packages/scalar-sketch/__tests__/fixtures/v1/sketch-vectors.json`,
  `packages/scalar-sketch/__tests__/fixtures/v1/compatibility-matrix.json`,
  `packages/scalar-sketch/__tests__/fixtures/v2/`, `packages/scalar-sketch/__tests__/runtime/expected.json`,
  `packages/scalar-sketch/__tests__/runtime/cases.ts`, `packages/scalar-sketch/__tests__/runtime/bun.test.ts`,
  `packages/scalar-sketch/__tests__/runtime/webview.test.ts`.
- **Approach:**
  1. First, make the compatibility table real. `SUPPORTED_VERSION_TRANSITIONS` types its version fields by symbol, so
     bumping the constant silently relabels every existing row, and the guard rejects on a wire-version equality check
     before the table is consulted, which makes the row clause tautological. Literalize the version fields and delete
     the pre-table short-circuit, or adding a row is a no-op that widens acceptance rather than narrowing it.
  2. Take a new package magic for the envelope generation, so a version-1 artifact fails at the first gate. A
     byte-offset re-cut of a live format needs a discriminant that is unambiguous at a fixed offset across both
     generations, and the current layout has none: version 1's byte 4 holds a 1, its byte 5 holds a family tag in the
     range 1 to 4, and its byte 6 holds a scalar tag that can read as payload version 2.
  3. Re-cut the header so the prefix, package header, and section directory match `@knotkit/wire`, and bump
     `SCALAR_SKETCH_WIRE_VERSION` — this package's payload version under KTD5's split — with a literal version-1 row
     retained.
  4. Replace the package-local dense-array and unsigned-integer guards with the wire equivalents, passing factory
     records so the thrown class stays `ScalarSketchParseError`.
  5. Create `__tests__/fixtures/v2/` rather than editing the version-1 fixtures, which declare themselves immutable and
     pin a binary hex string per vector; retain version 1 as the negative vector set and state who reviews the version-2
     vectors.
  6. Keep the validate-before-allocate ordering and the in-place state checks; only offsets move. Leave `json.ts` to U9.
  7. Remove producer-version equality from the acceptance predicate, keeping the producer SemVer as diagnostic
     provenance only, per KTD5. The code currently rejects unless the producer version equals the current package
     version, so the first release past `0.1.0` would invalidate every artifact already written. Add a test proving an
     artifact with a mismatched producer version is accepted when its payload version is supported.
- **Patterns to follow:** the transition-matrix discipline in `packages/scalar-sketch/src/internal/compatibility.ts`,
  once step 1 has made it a real lookup.
- **Execution note:** the runtime job is invoked in CI as `test:runtimes` while the package defines `test:runtime`; fix
  CI to invoke `test:runtime`, the command the Verification Contract names, since this is the unit that needs the job
  green.
- **Test scenarios:**
  - Every existing binary round-trip test passes against the re-cut header for all four families and every scalar kind.
  - Sixteen retained version-1 vectors, four families by four scalar kinds, are each rejected with the version or magic
    code.
  - Each version-1 vector mutated to satisfy the version-2 length reconciliation is still rejected — without this, the
    test only proves the length check fired.
  - Four rejections, each varying exactly one of payload version, producer version, hash identity, and seed schedule
    while the other three stay valid, pinning that the dimensions are independent rather than jointly short-circuited.
  - The re-cut prefix is byte-identical to one written by `@knotkit/wire` for the same package magic and versions.
  - A scalar-sketch artifact is rejected by each of the four container deserializers on the magic.
  - Golden version-2 fixtures asserted byte-equal.
  - Property: byte-level fixed point over canonicalized inputs.
- **Verification:** `bun --bun run verify`, `bun --bun run check:packed`, and the scalar-sketch runtime job all pass.
  The published evaluation record under `docs/evaluations/scalar-sketch/` is unaffected, because no accuracy or kernel
  behavior changed.

### U11. Documentation and records

- **Goal:** Make both formats discoverable at every tier of the disclosure ladder.
- **Requirements:** R15.
- **Dependencies:** U4 through U10.
- **Files:** `packages/wire/README.md`, `packages/disjoint-set/README.md`, `packages/heap/README.md`,
  `packages/snapshot-set/README.md`, `packages/trie/README.md`, `packages/scalar-sketch/README.md`, `README.md`,
  `docs/CHOOSING.md`, `docs/design/capability-records.md`, `skills/knotkit-select/SKILL.md`,
  `skills/knotkit-select/references/routing.md`, `CONTRIBUTING.md`.
- **Approach:**
  1. Rewrite each package's `Save and restore` section to name both pairs and to say when a caller wants which, as a
     predicate over facts the caller has rather than as advice. Document that a caller-supplied non-injective codec
     voids the round-trip contract, and that heap's comparator-blind contract is harder to eyeball in binary than in
     JSON.
  2. Document the envelope once in `packages/wire/README.md`, which U2 stubs and this unit completes; every other README
     cites it rather than restating it.
  3. Add the `@knotkit/wire` row to `docs/CHOOSING.md` beside `@knotkit/errors`, where substrate packages live, and to
     the root `README.md` package list, reusing the manifest description verbatim. Note that this row is written by hand
     under the interim exception in `CONTRIBUTING.md` and will be generated once the capability-record drift check
     lands. `skills/knotkit-select/` carries the same serialization guidance verbatim for agents consuming Knotkit from
     other repositories, so the binary-versus-JSON wording lands in both routing surfaces in this change or the two
     diverge the moment `serialize*` starts meaning binary.
  4. Update `docs/design/capability-records.md`, whose schema example names the current function spellings — a stale
     spelling there turns a cheap tier-1 read into a wrong answer.
  5. If `packages/*/knotkit.capability.json` exists by now, update each record's `serialization` block and add the file
     to each manifest's `files`. If not, record in `CONTRIBUTING.md` that the block must carry both formats when the
     records land.
  6. Add no changesets. `AGENTS.md` and `CONTRIBUTING.md` say a changeset follows publication, and every package is
     unpublished at `0.1.0`.
- **Patterns to follow:** the fixed README section order in `CONTRIBUTING.md`, and the predicate style required for
  `chooseWhen` in `docs/design/capability-records.md`.
- **Test expectation:** none — documentation only. The claims it cites are proven by U3, U8, U9, and the golden
  fixtures.
- **Verification:** `bun --bun run lint:ci` passes, every README section order matches `CONTRIBUTING.md`, and no routing
  document names a function that does not exist.

---

## System-Wide Impact

- The dependency tower gains an L1 package, the first addition to the substrate layer since the tree was laid out.
  `docs/design/agent-interface.md` describes L1 as owning a failure vocabulary, a source of randomness, and a source of
  identity; it now also owns a wire vocabulary.
- An envelope version bump becomes a coordinated six-package release, because every container depends on
  `@knotkit/wire`. That is the coupling independent publishing exists to avoid, so the envelope should be treated as
  frozen on arrival and payload versions used for everything else.
- Every container gains a workspace dependency, so browser consumers pull one more module. `@knotkit/wire` must stay
  free of runtime-specific APIs and of eagerly evaluated module-scope state.
- The rename is breaking for all four containers. The packages are unpublished, so no migration path is owed and no
  changeset is added, but the tripwires in KTD15 exist because a mixed local checkout can still produce the
  write-succeeds, read-fails shape.
- The five invariants stay intact: binary dispatch is on `kind` and never `instanceof`, the layout tables enroll new
  layouts in the sweep automatically, every new failure is a code, the element codec is injected rather than ambient,
  and every size and speed claim resolves to a bench case recorded outside the files later units rewrite.

---

## Risks & Dependencies

- **The 15% target may not be reachable everywhere.** A projection that is already fast-path-eligible has little
  headroom, and V8's `JSON.stringify` changed by more than a factor of two at version 13.8, so a win measured on an
  older engine may not exist on a newer one. Mitigation: U3 establishes the baseline on the post-facade-split module
  graph before any lever is applied, and U9 publishes the measured delta per package rather than restating the target.
- **A non-injective element codec silently corrupts two of the four packages.** Two distinct elements encoding to
  identical bytes merge on restore, dropping `size` and `setCount` in `disjoint-set` and shifting every snapshot answer
  in `snapshot-set`, with nothing thrown. Mitigation: R16 states the law, U12 proves the shipped codecs injective as a
  property, and U4 and U6 each carry a scenario asserting the documented failure for a non-injective codec.
- **Golden vectors are the only defense against silent byte drift.** A format whose entire test story is self-consistent
  round trips lets a future refactor change the emitted bytes with every test still passing, breaking every artifact
  already on disk. Mitigation: R17 requires committed fixtures per package and layout, asserted byte-equal.
- **The scalar-sketch compatibility table does not do what its name says.** Its version fields are typed by symbol and
  its guard short-circuits before the table is read, so a retained version-1 vector would pass even with the table
  deleted. Mitigation: U10 step 1 literalizes the rows and removes the short-circuit before anything else, and the
  version-1 rejection test is paired with a mutated variant so it cannot pass on the length check alone.
- **A shared envelope invites a shared error class.** If `@knotkit/wire` ever names a code, every package's closed error
  list becomes decorative. Mitigation: KTD2 makes an exhaustive factory record the only path, U12 tests it from the
  inside, and U8 tests it end to end through a public entrypoint.
- **Benchmark credibility.** Vitest's benchmark options live under the `benchmark` key; placing them in `baseTestConfig`
  would leave every margin-of-error claim resting on defaults. Running old and new implementations in one process also
  pollutes inline caches. Mitigation: U3 adds a separate `baseBenchmarkConfig`, and both U3 and U9 require separate
  processes and a reproducing second run.
- **Benchmarks have no CI home.** `bench` is not run by any workflow, so U9's exit criterion is verified by a person.
  Mitigation: the README `Performance` section is the claim's address per invariant 5, and U9 names who measured it and
  on which engine version.

---

## Verification Contract

| Gate                    | Command                                                          | Applies to         |
| ----------------------- | ---------------------------------------------------------------- | ------------------ |
| Full local gate         | `bun --bun run verify`                                           | every code unit    |
| Format and lint alone   | `bun --bun run lint:ci`                                          | U1, U11            |
| Packed-package contract | `bun --bun run check:packed`                                     | U2, U12, U10, U11  |
| Workspace resolution    | `bun install`                                                    | U2, U3, U4–U7, U10 |
| Performance evidence    | `bun --bun run --filter @knotkit/<package> bench` and `bench:v8` | U3, U9             |
| Cross-runtime proof     | `bun --bun run --filter @knotkit/scalar-sketch test:runtime`     | U10                |
| Release gate            | `bun --bun run verify:release`                                   | end of Phase 5     |

`verify` already chains `lint:ci`, `typecheck`, `test`, `build`, and `check:exports`, so those are not listed
separately. `check:packed` is not in `verify` but runs on every CI push, and it is the gate a new publishable package is
most likely to fail.

The optimization gate is measurable and is the exit criterion for U9: outbound projection plus `JSON.stringify`, and
inbound `JSON.parse` plus rehydration, each at least 15% faster than the figures in
`docs/evaluations/serialization/baseline.json`, with a margin of error under 2%, reproduced on V8 and JavaScriptCore,
against a stated engine version.

---

## Definition of Done

**Global**

- The four container packages read and write binary through one envelope, and either `@knotkit/scalar-sketch` does too,
  or it is recorded as pre-envelope in `packages/wire/README.md` and `docs/CHOOSING.md` and U10 is explicitly deferred.
- Every layout in every `*_KINDS` array round-trips through binary, proven by a sweep that names no layout, and is
  pinned by a golden byte fixture.
- Every JSON projection is exported under its `Json` name, no canonical binary export carries a suffix, and both rename
  tripwires raise.
- Every new decode failure has a code in its package's `*_PARSE_ERROR_CODES` array, the shared spellings are proven
  identical across packages, and every new word is in `docs/design/vocabulary.md`.
- Every size and speed claim in a README resolves to a named benchmark case, and the baseline lives in an artifact no
  unit rewrote.
- `bun --bun run verify` and `bun --bun run check:packed` pass.
- No abandoned encoding experiment, commented-out layout, or dead benchmark harness remains in the diff.

**Per unit**

- U1: every name used in later units appears in the vocabulary tables, and no module name means two things.
- U2: the empty package passes `check:packed`; the root tsconfig and the CI path filter know about it.
- U12: guards throw the caller's error and never a wire error; a hostile length field, an overlapping section, a
  non-zero pad, and a resizable buffer each raise before allocation.
- U13: every existing test passes with only symbol and import-path edits.
- U3: baselines recorded in `docs/evaluations/serialization/baseline.json` with a margin of error under 2%, reproduced
  on a second run.
- U4–U7: binary round trip preserves each package's documented contract, golden fixtures match, and binary is smaller
  than JSON at every benchmarked size.
- U8: the sweep fails when a kind lacks a header mapping or a shared code is misspelled.
- U9: the 15% gate is met in both directions, or the measured delta and its reason are published; the schema version is
  bumped wherever the emitted shape changed.
- U10: the transition table is a real lookup, and sixteen version-1 vectors plus their mutated variants are all
  rejected.
- U11: no routing document names a function that does not exist, and no changeset was added.

---

## Deferred / Open Questions

### From 2026-08-31 review

- **The 15% speed target has three conflicting authorities** — Goal Capsule, R11 (the 15% speed requirement), and U9
  (P1, product-lens, adversarial, cross-model, confidence 100)

  Implementers cannot tell whether missing the 15% JSON-speed target blocks completion: the stop condition halts the
  plan, U9 and the Definition of Done accept a published shortfall, and R11 binds both directions on every package while
  the plan names an inbound lever for only two of them. Reviewers split between demoting the gate to a published delta
  with a no-regression floor and hardening it into a strict exit gate; the direction is the author's to set.

- **The decode budget has no owner, units, values, or override** — R20 (the decode-work bound) and U12 (P1, feasibility,
  security-lens, adversarial, cross-model, confidence 100)

  Five packages will invent five diverging limits for the plan's named denial-of-service control, and a fixed cap lets a
  large legitimate structure serialize and then fail to decode — the write-succeeds, read-fails shape the plan calls its
  worst failure class. A caller-suppliable decode option with documented per-package defaults, a fixed constant, and a
  buffer-proportional bound are all defensible; the choice changes every deserializer's public signature, so it should
  be settled once in U12 before U4 through U7 inherit it.

- **No byte-level wire schema exists before implementation** — High-Level Technical Design (P1, cross-model,
  confidence 100)

  Field widths and encodings for versions, tags, offsets, and directory framing are unspecified, so golden fixtures pin
  whatever the U12 implementation happens to emit rather than a format specified first. The plan calls its layout
  deliberately directional, and a single shared implementation plus fixtures does pin the bytes in practice — whether a
  byte-level schema must precede U12, or may be written from the implementation into the wire README, is the author's
  call.

- **The persisting caller is prospective, not observed** — Problem Frame (P2, product-lens, adversarial, cross-model,
  confidence 75)

  No consumer, complaint, or metric motivates the persistence work — the in-tree problem workloads import no serializer
  — while the format commits a permanent wire-compatibility surface across five packages. The analytical case is strong
  and scalar-sketch set the precedent; stating that this ships ahead of demand, and what signal would justify the
  four-package public surface, keeps the bet explicit.

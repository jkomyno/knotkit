# The agent interface

Knotkit's largest consumer group is coding agents working in repositories that are not this one. An agent arrives with a
task ("dedupe this stream", "route these paths", "make this simulation reproducible"), a token budget, and no memory of
this tree. This document defines the layer that answers such an agent correctly, cheaply, and in one pass.

It is a design document, not a checklist. The obligations it creates live in [`AGENTS.md`](../../AGENTS.md) and
[`CONTRIBUTING.md`](../../CONTRIBUTING.md); the artifacts it specifies live in
[`capability-records.md`](./capability-records.md), [`vocabulary.md`](./vocabulary.md), and the routing guide generated
from the records, [`routing.md`](../../skills/knotkit-select/references/routing.md).

## The five invariants

Knotkit is legible to an agent because the same five statements are true of every package. An agent that knows them can
predict the shape of a package it has never opened, and every new package is obliged to keep that prediction correct.

1. **A capability is a factory.** Every structure is reached through a `camelCase` factory that returns a documented
   interface of `readonly` arrow properties. There is no `new`, no subclassing, and no builder. An agent never has to
   discover how to construct anything.
2. **A variant is a `kind`.** Interchangeable implementations of one contract carry a serializable, spelled-out,
   kebab-case `kind`; the package exports the closed `*_KINDS` array that enumerates them and the frozen `__*_LAYOUTS`
   table that constructs them. An agent can enumerate, sweep, and dispatch over variants without reading source and
   without `instanceof`.
3. **A failure is a code.** Every throw is a package-scoped `KnotkitError` subclass carrying a code from that package's
   closed, exported list. An agent can branch on failure exhaustively, and a type error tells it when the list grew.
4. **Nondeterminism is injected.** Randomness, hashing, ordering, time, and iteration order enter through parameters —
   `knotkit/prng`, `knotkit/hash`, `Order`, `Clock` — never through ambient state. Any result an agent reports can be
   replayed from its seed by a reader who has only the seed.
5. **A claim has an address.** A measured performance or accuracy claim names its value, its scope, and the benchmark
   case or published evaluation that produced it. A model-derived claim says it is an estimate and states its scope.

These are load-bearing. A package that breaks one of them does not merely differ in style: it forces every future agent
to read its source to learn what the other packages advertise, and it invalidates the skills that route work here.

## The tower

Dependencies are acyclic, and `check:capabilities` proves it from the imports: one manifest covers every module, so no
manifest declares who may import whom. A layer names the layers below it and never the layers above it, and a package
may name packages in its own layer: `evolution` draws from `sampling` within L3, and `graph` orders its shortest-path
frontier with `heap` within L2.

```
L4  evidence     problems/*, packages/*/__tests__/bench
L3  policy       sampling, evolution, cas, distance, distribution, hypothesis-test, fixpoint
L2  structure    heap, disjoint-set, e-graph, trie, snapshot-set, scalar-sketch, cache, rate-limit, deque, bitset, graph, inverted-index, prefix-index, term-index, ordered-map, frequency-table, sorted-merge, sorted-block, interval-index, static-filter
L1  substrate    errors, prng, hash, wire, testing, combinatorics, key-encoding
L0  vocabulary   AGENTS.md, contributing/design/vocabulary.md
```

- **L0 vocabulary** is not code. It is the closed set of words the tree is allowed to use — verbs, accessor names, kind
  spellings, error categories, test grammar. It is the reason an agent can guess `size`, `has`, `add`, `delete`,
  `serialize*`, and `*_ERROR_CODES` correctly in a package it has never opened.
- **L1 substrate** owns the primitives shared by higher layers: a failure vocabulary, a source of randomness, a source
  of identity, a binary wire vocabulary, exact counting, and order-preserving keys. Nothing at L1 depends on anything
  else in the tree except `knotkit/errors`, with one exception: `testing` also depends on `knotkit/wire`, for the
  envelope it edits and tampers with in a decoder's suite. `testing` depends on `knotkit/errors` for the shape a
  captured failure is asserted against.
- **L2 structure** holds state. Each package defines a structure contract and a closed error-code list. Interchangeable
  layouts carry a `kind`. Packages with a persistence contract provide a serialization pair.
- **L3 policy** holds no state that outlives a call, or holds it explicitly (`reservoirSampler`, `evolution`), and
  consumes L1 randomness through injected parameters rather than owning it. `cas` is the storage-side member: it owns no
  bytes itself, and injects both the hash that names an artifact and the backend that keeps it. A distribution receives
  its source on every draw. Hypothesis tests use distributions to evaluate null probabilities.
- **L4 evidence** is where the interchangeability claimed at L2 and L3 is proven. `problems/*` exists so that a layout
  swap is a table entry rather than an edit, and so the benchmark measures the layouts against a workload nobody tuned
  them for.

The `problems/*` split — `src/injection.ts` declares factory contracts and imports nothing concrete,
`src/injectables.ts` is the single module naming knotkit structures, and a frozen preset table enrolls each layout in
tests and benchmarks at once — is the tree's canonical demonstration of invariant 2. It is also the shape an agent
should reproduce when it wires knotkit into a third-party repository: declare the contract, name the concrete choice
once, and keep the algorithm body free of layout names.

## The four questions, and where each is answered

An agent arriving with a task asks at most four questions. Each has exactly one canonical answer site, and each site is
budgeted so the agent can afford to read it whole.

| #   | Question                   | Canonical answer                                                                                                                              | Budget    |
| --- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 1   | Which package solves this? | generated router: [Choose a module](https://knotkit.jkomyno.dev/choosing/), [`routing.md`](../../skills/knotkit-select/references/routing.md) | ~1 screen |
| 2   | Which variant, and why?    | package README `Choose an implementation`, plus `*_KINDS`                                                                                     | ~1 screen |
| 3   | How do I call it?          | package README `API`, plus the emitted `.d.ts`                                                                                                | as needed |
| 4   | Will it hold up?           | package README `Performance`, plus `__tests__/bench`                                                                                          | as needed |

Two rules keep those sites honest. First, **an answer appears once**: the router table routes and does not explain, the
`Choose an implementation` section discriminates and does not re-teach the API, and the `Performance` section cites
evidence rather than restating it. Second, **an answer that would be a judgment call is written as a predicate**: not
"consider a k-ary heap for large heaps" but "choose `minKPriorityQueue(4, …)` when decrease-key outnumbers pop, because
a flatter tree pays fewer sift-down levels". A predicate is checkable by an agent that has the caller's actual numbers;
a suggestion is not.

## Progressive disclosure, and its budget

The cheapest correct answer wins. The tiers below are ordered by cost, and an agent should stop at the first tier that
settles its question. Each tier is obliged to be _self-terminating_: it either answers, or it names the next tier
precisely, and it never leaves the agent to guess.

| Tier | Artifact                                  | Reader                      | Cost   |
| ---- | ----------------------------------------- | --------------------------- | ------ |
| 0    | router generated from tier 1              | any agent, any repository   | tiny   |
| 1    | `packages/<name>/knotkit.capability.json` | agent or tool, machine-read | small  |
| 2    | package `README.md` section               | agent or human              | medium |
| 3    | emitted `.d.ts` and doc comments          | agent writing the call      | medium |
| 4    | `src/` and `__tests__/`                   | agent changing or verifying | large  |

Tier 1 is the rung that makes the others cheap: a single machine-read record per package that a skill in a foreign
repository can consume without cloning knotkit. Every publishable package now carries one, the index is generated from
them, and `check:capabilities` fails when a record and its package disagree. The schema and the drift rules are
[`capability-records.md`](./capability-records.md).

## What "agent-accretive" obliges

Accretive means each addition makes the next agent's job easier rather than adding one more thing to read. Concretely:

- **A new package extends a closed enumeration; it does not add a concept.** A new structure adds one row to the router
  table, one capability record, one `*_KINDS` array, and one error-code list. If it needs a word the tree does not have,
  the word is added to [`vocabulary.md`](./vocabulary.md) first and used second — never settled locally and
  back-propagated later.
- **Generated beats written.** The capability index and the skill's preinstall guide are generated from the capability
  records and checked for drift in CI. CI also checks that the hand-written router covers every module.
- **Every variant is reachable without naming it.** `__*_LAYOUTS` tables mean a caller — a benchmark, a property test, a
  third-party sweep — can cover every layout by iterating, so adding a layout enrolls it everywhere at once. This is the
  single highest-leverage ergonomic in the tree: `problems/*` proved it privately, three times over, before the packages
  exported the tables that make it available to everyone else.
- **The failure path is as legible as the success path.** A closed error-code list plus structural matching means an
  agent handling knotkit errors in a foreign repository writes the same code it would write here.

## Anti-goals

- **No `knotkit/all` facade.** A barrel package would defeat the browser bundle boundary that every package is designed
  around, and it would let an agent pull five structures when it needed one. The capability index gives an agent the
  single view it wants at build time, at zero runtime cost.
- **No runtime registry or reflection.** Discovery is a repository-time and index-time concern. Nothing in `src/`
  enumerates other packages.
- **No convenience layer that hides the injection.** A "just give me a random shuffle" helper that owns its own seed
  breaks invariant 4 and removes the property that makes knotkit worth choosing.
- **No prose that outranks a benchmark.** Where a README and an evaluation record disagree, the record is right and the
  README is a bug.

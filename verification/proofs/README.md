# Data structure proofs

Install the [Dafny 4.11.0 binary distribution](https://github.com/dafny-lang/dafny/releases/tag/v4.11.0), put its
`dafny` directory on `PATH`, and run `bun run check:proofs` from the repository root. CI uses the checksum-pinned Linux
distribution and its bundled Z3. Dafny checks the lemmas symbolically for arbitrary values satisfying their
preconditions. The separate CI step installs Dafny. Local `bun run verify` runs the Bun checks and
`bun run check:proofs` runs the symbolic proofs. The standard arithmetic and finite-set lemmas ship with that
distribution.

## String distances

`bun run check:structures distance` checks 463 histories over 21 strings, including empty strings, repeated symbols,
astral code points, and a swap that spans an inserted symbol. The replay calls all four public comparisons. Its bounded
Damerau–Levenshtein oracle enumerates edits through budget three. The TLA+ model checks its cutoff against those results
and computes Indel, the Jaro–Winkler ratio, and two weighted alignments independently.
[Model](../models/StringDistances.tla) · [Replay](../string-distances.mjs)

[StringDistances.dfy](StringDistances.dfy) checks the following facts symbolically.

- **Bounded Damerau–Levenshtein.** A prefix length difference is a lower bound on the edit cost. Adding the remaining
  length difference gives the two diagonal bounds. Packed predecessor indices agree with the matrix coordinates. An
  earlier target position more than one column before the active band cannot contribute a swap within the budget. The
  implementation still checks the immediately preceding position, which can supply a one-edit diagonal swap.
- **Indel.** Every insertion and deletion script costs the sum of its two sequence lengths minus twice the number of
  kept positions. Kept positions form a common subsequence. The multiword subtraction lemma bounds each resulting word
  and its borrow. The bounded replay checks distances against a recursive longest common subsequence.
- **Jaro–Winkler.** Given valid match, mismatch, and prefix counts, the exact-rational Jaro score and prefix-adjusted
  score are in [0, 1]. The prefix boost only increases the score.
- **Weighted Levenshtein.** Transposing the alignment preserves the exact score when insertion and deletion exchange
  costs and each substitution keeps its original source-to-target order.

The bounded replays and unit tests call the TypeScript implementation, including the band edge, multiword Indel, and
Jaro–Winkler occurrence lists.

## Deque

`Deque.FromEmpty` proves an upper bound of **11m slot operations** for any sequence of m successful pushes and pops on
an initially empty deque, after its initial allocation. Construction allocates at most eight slots. Count constructor
items as initial pushes. The model allows either end, finite positive capacities, and the default infinite capacity. It
also permits an unchanged state for a pop on an empty ring and charges the ordinary operation allowance for it. The
public API throws on that call. The theorem covers successful operations. A growing push can take linear work on its
own.

The cost unit is one indexed read, indexed write, or initialized storage slot. In `createDeque`, an ordinary insertion
or removal uses at most three units, including eviction of the opposite end. Growth at size s doubles the storage,
initializes 2s slots, and reads and writes s elements to unwrap the ring. Both layouts copy the two disjoint segments
exactly once. The potential `4 * max(0, 2*size - slots)` pays for growth. This model counts logical storage work. Engine
allocation latency, garbage collection, iteration, failed allocations and `clear()` are outside that count.
[Proof](Deque.dfy) · [Shared ring](../../packages/deque/src/internal/ring-buffer.ts) ·
[Array allocation and copy](../../packages/deque/src/array-deque.ts) ·
[Typed-array allocation and copy](../../packages/deque/src/float64-array-deque.ts)

## Reservoir

For a stream of n positions and capacity k with 0 < k ≤ n ≤ 2³², each k-subset of positions has probability **1 /
C(n,k)**. The hypothesis is that successive `floor(random() * 2**32)` values are independent uniform 32-bit words,
including after earlier rejected words. The TypeScript `RandomSource` type only specifies a range. An arbitrary callback
or a particular seeded generator needs its own randomness argument. Equal payloads at distinct positions are separate
population members. For k = 0 the implementation retains the unique empty subset without drawing. For n ≤ k it retains
every arrival without drawing.

1. **Rejection sampling.** `Branches` counts all possible first words according to the cutoff and remainder in
   `uniformInt`. `FirstWord` proves that each residue has exactly ⌊2³² / bound⌋ accepted preimages. `Completed` counts
   length-d word strings that produce a requested sequence of draws by the deadline, allowing any unused suffix.
   `EqualTraces` proves that every legal sequence for the same bounds has the same count. A rejection consumes one word
   and retries the same request. `CountDecoded` equates this count to an enumeration of word strings, each classified by
   its single decoded path. `TooShort` proves that d words cannot finish more than d calls. [Proof](Rejection.dfy) ·
   [Word conversion, cutoff and retry](../../packages/prng/src/uniform-int.ts)
2. **Slot replacement.** `Runs` starts with positions 0 through k−1. For each new position it enumerates every accepted
   slot, retaining multiplicity when choices produce identical arrays. `UniformSubset` counts histories whose final
   membership is exactly the target. The count divided by all histories is the falling-factorial ratio (k)ₖ / (n)ₖ. This
   equals 1 / C(n,k). [Proof](Reservoir.dfy) ·
   [Fill, replacement and skip branches](../../packages/sampling/src/internal/reservoir-core.ts) ·
   [Vitter, Algorithm R](https://www.cs.umd.edu/~samir/498/vitter.pdf)
3. **Composition.** `TraceSpace` proves that replaying the accepted-slot histories gives precisely those reservoir rows.
   `UniqueTrace` proves that every legal history occurs exactly once. `Raw` counts each length-d word string directly,
   testing its decoded output at the leaf. `RawByPath` proves that this count agrees with the sum grouped by accepted
   histories. `ExactRawSubset` gives the subset ratio conditional on completion by the deadline and proves that its
   denominator is positive exactly when d ≥ n−k. [Proof](WordReservoir.dfy)

To pass from finite counts to the probability statement, IID words give each length-d string mass 1 / (2³²)ᵈ. The
checked `PrefixMass` inequality bounds the probability of a still-pending call after d fresh words by 2⁻ᵈ. After each
fixed finite consumed prefix the IID suffix obeys the same bound. Summing over the countably many stopping prefixes and
applying this argument to the finite sequence of calls gives almost-sure completion. The completion-by-deadline events
increase to that event, so their limiting subset probability is the same ratio. This last measure-theoretic argument is
on paper. The Dafny theorems cover finite counts at every deadline and the single-call tail inequality.

## Count-Min point queries

Fix a weighted stream and a query key before choosing row hashes. Let W be the total accepted weight, f the key's
frequency, w the realized width and d the realized depth. For any row hashes the estimate is at least f. Under the
collision and independence assumptions below, the probability that the estimate exceeds **f + eW/w** is at most **e⁻ᵈ**.
This is the point-query guarantee in section 4.1, Theorem 1 of
[Cormode and Muthukrishnan](https://doi.org/10.1016/j.jalgor.2003.12.001).

- **State and estimate.** Starting from `Initial`, each cell holds the sum of the accepted weights mapped there.
  `UpdateHistory` and `MergeHistories` preserve this invariant, including a compatible self-merge. On a reachable state,
  overflow depends only on total weight. A rejected operation leaves the receiver unchanged. `PointQuery` proves that
  the minimum selected counter covers the true frequency. [CountMin.dfy](CountMin.dfy)
- **Reduction.** `ReduceHistory` folds congruent columns into a divisor width and keeps a prefix of rows. Each partial
  sum fits in a 32-bit counter. The reduced table represents the same stream at the new dimensions.
  [CountMin.dfy](CountMin.dfy)
- **Statistical error.** For each row, every stream key distinct from the query collides with it on at most 1/w of the
  entries of its finite hash family. The row choices are independent and uniform within each family. `ExpectedNoise`
  bounds expected collision weight by W/w. `Markov` bounds the number of family entries above the error threshold.
  `FrequencyGuarantee` counts the row tuples whose table estimate exceeds that threshold. `CountQueries` connects that
  enumeration to the row minima, and `QueryOfState` gives the same estimate for any state representing the stream with
  those rows. [CountMinProbability.dfy](CountMinProbability.dfy)

The checked theorem allows any real multiplier a ≥ 1. At additive error aW/w its failure bound is 1/aᵈ. Substituting a =
e gives the ideal real-valued formulas behind the exposed `epsilon` and `confidence`. A reduced width or depth uses its
own bounds and requires the collision assumption at that width. A deterministic seed fixes a particular tuple.
SplitMix64-derived XXH64 rows have no independence proof here. The theorem covers a fixed query and stream, including
zero total weight. It makes no simultaneous claim for adaptively chosen queries.

The TypeScript implementation indexes a flat 32-bit counter array with the low hash word modulo the width. The proof
groups those counters by row and models rejected overflow as an unchanged receiver. It assumes an initially empty sketch
or restored state representing the stated stream. Hash execution, wire decoding, and JavaScript floating-point
evaluation of the sizing formulas are outside the proof.
[Runtime](../../packages/scalar-sketch/src/internal/count-min-sketch.ts) ·
[Model equivalence and reduction tests](../../packages/scalar-sketch/__tests__/unit/count-min-sketch.props.test.ts) ·
[Overflow and atomicity tests](../../packages/scalar-sketch/__tests__/unit/count-min-sketch.test.ts)

## HNSW search

For a finite directed base graph, **a search width at least the corpus size returns the best k vertices reachable from
the entry chosen by the upper layers**. If fewer are reachable, it returns them all. With a smaller width, the retained
heap holds the best entries among the base-layer IDs encountered before the search stops. The order is squared distance
then input ID. [Dafny proof](Hnsw.dfy) · [TypeScript search](../../problems/nearest-neighbors/src/hnsw.ts)

- `Descend` proves that upper-layer routing terminates at a vertex with no better outgoing neighbor. Each hop strictly
  improves the distance and ID pair on a finite layer.
- `InitialHeap` and `Admit` establish the bounded heap invariant from one entry through each new discovery. When the
  heap is full, a new ID enters exactly when it outranks the worst retained ID. The visited set suppresses repeats.
- `FullWidth` proves termination and reachability for arbitrary directed edges, including cycles and disconnected
  components. At full width every fresh neighbor fits. Every pending vertex is retained, so its distance is at most the
  worst retained distance. The strict stopping condition permits expansion at equality. Each expansion processes one
  previously unexpanded vertex. At termination the discovered set is the smallest successor-closed set containing the
  entry.
- `Top` specifies draining in distance and ID order and taking the first k. It proves the output length, strict order,
  membership, and that every returned ID precedes every omitted member of the pool.

The proof assumes valid outgoing IDs and a fixed distance ordering. Finite distance values, including ties, are
represented by their integer ranks. The set model abstracts the two heaps, bitset and packed edge rows. Graph
construction, layer sampling and floating-point arithmetic are outside the symbolic proof. The finite replays check the
public constructors and searches on concrete inputs.
[Replay bounds](../../problems/nearest-neighbors/README.md#formal-verification)

## Keeping the proofs aligned

The correspondence to TypeScript is reviewed by hand. The numerical constants and transition guards above are its
assumptions. When changing growth, copying, eviction, the rejection cutoff, slot selection, Count-Min counters, row
hashing or HNSW candidate admission and pruning, review the linked source and proof together. Run
`bun run check:proofs`, `bun run check:structures deque sampling scalar-sketch nearest-neighbors`, and
`bun test --conditions=@knotkit/source deque/__tests__/unit/` from `packages/`. The deque test measures slot accesses on
the actual array ring across wrapped growth and eviction. The bounded reservoir replay checks real draws including a
rejected word. Neither check establishes a general TypeScript-to-Dafny refinement theorem.

## Indexed skip list

Positions count base-level entries from the head (zero). A missing forward link ends at the current size, so the last
node may have a zero terminal span. `SplitSpan` checks the two assignments in `set` against the inserted and shifted
destination positions. `JoinSpans` checks the deletion splice, including a terminal destination. `BypassSpan` checks
levels crossing an inserted or deleted node, and `Select` models the complete top-down walk in `at`. For any nonempty
height and valid index it proves the returned entry has one-based position `index + 1`. It assumes forward links
advance, their spans equal position differences, and level zero visits consecutive entries.

These arithmetic lemmas assume correct starting positions and spans. The separate TLA+ replay exercises the actual
public operations after insertion, replacement and deletion, across three bounded tower schedules. In a mutation check,
omitting the increment on a bypassed level failed after `set(2, 2)` then `set(1, 1)` under the shrinking-towers
schedule. The expected time bounds depend on the distribution of tower heights. [Dafny lemmas](./IndexedSkipList.dfy) ·
[Implementation](../../packages/ordered-map/src/indexed-skip-list-ordered-map.ts) ·
[TLA+ model](../models/OrderedMap.tla)

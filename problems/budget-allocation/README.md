# Budget allocation

Spread a budget of r units across advertising channels so that the expected number of customers reached is as large as
possible. Each unit on channel `s` reaches customer `t` independently with probability `p_st`. The objective
`f(x) = Σ_t 1 − Π_s (1 − p_st)^{x_s}` is monotone and DR-submodular on the integer lattice: a channel's next unit is
worth less as more units are spent, but a second unit on one channel can still be the best move. This private workload
compares full-scan greedy, lazy greedy over an injected `@knotkit/heap` max-heap, and stochastic greedy over injected
`@knotkit/prng` randomness. It checks them against the exact optimum, enumerated on small instances.

## Origin

The workload ports the budget-allocation experiments of the author's MSc thesis repository,
[`jkomyno/lattice-submodular-maximization` at commit `e03c8bc`](https://github.com/jkomyno/lattice-submodular-maximization/tree/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb)
(MIT). The thesis code accompanies Schiabel, Kungurtsev, and Marecek,
[_Randomized Algorithms for Monotone Submodular Function Maximization on the Integer Lattice_](https://arxiv.org/abs/2111.10175)
(arXiv:2111.10175, 2021). The objective is the budget allocation model of Alon, Gamzu, and Tennenholtz (WWW 2012),
studied on the lattice by Soma, Kakimura, Inaba, and Kawarabayashi (ICML 2014). SGL-I is ported from the upstream code,
which spends one unit per sampled batch. The paper's Algorithm 1, SGL-III, instead binary-searches how many units to
add, and is not ported here. Full-scan greedy is the classic baseline. Lazy greedy (Minoux, 1978) is added here because
it is the algorithm a priority queue exists for.
[SGL-I](https://github.com/jkomyno/lattice-submodular-maximization/blob/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb/python/benchmark/algo/SGL_I.py#L8-L57)
·
[Objective](https://github.com/jkomyno/lattice-submodular-maximization/blob/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb/python/benchmark/objective/BudgetAllocation.py#L45-L57)
·
[Batch size](https://github.com/jkomyno/lattice-submodular-maximization/blob/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb/python/benchmark/utils/compute_sample_size.py#L11-L12)
·
[Default ε](https://github.com/jkomyno/lattice-submodular-maximization/blob/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb/python/benchmark/conf_utils/get_algo.py#L116-L117)

Upstream evaluates on KONECT's WikiLens and MovieLens ratings, which are third-party data and are not vendored here. The
instances below are simulated with the same shape: channels reach a uniformly drawn number of distinct customers, and
bounds and budgets follow upstream's configuration. Upstream maps a rating to a probability by dividing by the maximum
rating, which gives values from 0.1 to 1. Those activate every customer of a dense instance within a few units, so the
fixture draws probabilities from 0.02 to 0.2 instead.
[Upstream preprocessing](https://github.com/jkomyno/lattice-submodular-maximization/blob/e03c8bcc5fcf5bf79a6ae81f145757cf3fdff7cb/python/benchmark/dataset_utils/wikilens_ratings.py#L39-L65)
· [Fixture parameters](./fixtures/instances.json)

## Usage

```ts
import { splitmix32 } from '@knotkit/prng'
import {
  GAIN_HEAP_PRESETS,
  INSTANCE_GRAPH_PRESETS,
  budgetAllocationInstance,
  lazyGreedyAllocation,
  stochasticGreedyAllocation,
} from 'src'

const instance = budgetAllocationInstance(
  {
    channelCount: 2,
    customerCount: 3,
    bounds: [2, 2],
    edges: [
      [0, 0, 0.875],
      [0, 1, 0.875],
      [1, 2, 0.125],
    ],
  },
  INSTANCE_GRAPH_PRESETS['compressed-sparse-row'],
)
const lazy = lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary)(instance, 2)
// lazy.picks is [0, 0]: the second unit on channel 0 is worth 0.21875, more than channel 1's 0.125
const sampled = stochasticGreedyAllocation(splitmix32(1))(instance, 2)
```

Every solver returns the units per channel, the channel of each spent unit in order, the value from the definition, and
the number of marginal-gain evaluations. Solvers spend the whole budget unless every channel reaches its bound.
`budgetAllocationInstance` throws `BudgetAllocationInvalidInputError` with `INVALID_INSTANCE` for a count, bound,
endpoint, or probability outside `(0, 1]`. A solver throws it with `INVALID_BUDGET` for a budget that is not a
nonnegative integer. `stochasticGreedyAllocation` throws it with `INVALID_OPTIONS` for an `epsilon` outside `(0, 1)`.

## Solvers

All three share one marginal-gain oracle. It keeps each customer's probability `q_t` of staying inactive, so one more
unit on channel `s` is worth `Σ_t q_t · p_st`. Evaluating that gain walks the channel's edges once, and spending the
unit multiplies each `q_t` by `1 − p_st`. An evaluation is the oracle call the upstream code counts.
[Oracle](./src/internal/gains.ts)

- **`greedyAllocation`** evaluates every open channel each round and spends on the largest gain, with the lower channel
  winning a tie. A DR-submodular objective is a submodular set function over copies of each channel, so with budget r
  greedy reaches at least `1 − (1 − 1/r)^r` of the optimum (Nemhauser, Wolsey, and Fisher, 1978). That costs `r · n`
  evaluations for n channels.
- **`lazyGreedyAllocation(createHeap)`** keeps each channel's last gain in a max-heap. Diminishing returns makes a
  cached gain an upper bound, so a root computed in the current round beats every other channel. A stale root is
  re-evaluated in place with `replaceRoot`. It spends the same units in the same order as full-scan greedy.
  [Implementation](./src/lazy-greedy-allocation.ts)
- **`stochasticGreedyAllocation(random, epsilon?)`** is SGL-I. Each pass shuffles the open channels with `shuffled` from
  `@knotkit/sampling` and splits them into batches of `max(⌊ln(1/ε) · n / r⌋, 1)`. Each batch spends one unit on its
  best gain. The default `ε = 1/(4n)` is upstream's. [Implementation](./src/stochastic-greedy-allocation.ts)

## Injected layouts

Lazy greedy takes a `GainHeapFactory`, and `GAIN_HEAP_PRESETS` supplies `@knotkit/heap`'s binary max-heap and its k-ary
max-heap at arities 2, 4, and 8. The keys are local labels, as in `problems/mst`, because `KHeapKind` does not encode
arity. An instance stores its influence edges through an `InstanceGraphFactory`. `INSTANCE_GRAPH_PRESETS` keys
`@knotkit/graph`'s compressed sparse rows and adjacency lists by `GraphKind`. The adjacency matrix is left out because
its rows span every vertex, so every gain evaluation would scan all customers. [Tables](./src/layouts.ts) ·
[Injectables](./src/injectables.ts)

## Correctness

The references in [`__tests__/support/oracle.ts`](./__tests__/support/oracle.ts) share no code with `src/`. One computes
the objective customer by customer from the edge list. The other enumerates every allocation within the bounds and the
budget. Seeded properties over instances of up to four channels and four customers, with probabilities in eighths, check
the following, under both graph layouts:

- full-scan greedy reaches `1 − (1 − 1/r)^r` of the enumerated optimum;
- lazy greedy over every heap spends exactly full-scan greedy's units, in order, with the same value;
- stochastic greedy stays within the bounds and spends the whole budget it can. Given the same seed, it makes the same
  picks and the same number of evaluations as a reference SGL-I that compares objective values the way the upstream code
  does.

On the two simulated instances, the dataset test checks lazy greedy against full-scan greedy for every heap, graph
layout, and budget. It pins each value and evaluation count, and requires stochastic greedy to stay within 1% of greedy
on 10 seeds. [Conformance](./__tests__/dataset/conformance.test.ts) ·
[Solver properties](./__tests__/unit/solvers.test.ts)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun --bun run bench --reporter=json --outputFile=/tmp/budget-allocation.json`. Both instances
use SplitMix32 seeds from 20261119, with bounds drawn from 10 to 50. `low-overlap` has 300 channels, 6,000 customers,
and 7,763 edges, about 1.3 channels per customer. `high-overlap` has 150 channels, 1,500 customers, and 14,918 edges,
about ten channels per customer. Each row uses 5 warmups and 30 measured runs. Times are milliseconds per solve, taking
the median p50 of three fresh Bun 1.4.4 processes on an Apple M1 Pro. Stochastic greedy uses seed 20261119.
`bun run quality` prints the value table. [Timed cases](./__tests__/bench/budget-allocation.bench.ts) ·
[Quality report](./__tests__/bench/quality.ts)

| Instance       | Budget | Greedy ms (evaluations) | Lazy ms (evaluations) | Stochastic ms (evaluations) | Stochastic / greedy, 20 seeds (min, mean) |
| -------------- | -----: | ----------------------: | --------------------: | --------------------------: | ----------------------------------------: |
| `low-overlap`  |     75 |          4.274 (22,500) |           0.267 (576) |               0.631 (2,052) |                            0.9967, 0.9979 |
| `low-overlap`  |    150 |          8.465 (45,000) |           0.456 (956) |               0.618 (2,052) |                            0.9957, 0.9971 |
| `low-overlap`  |    300 |         17.022 (90,000) |         0.809 (1,768) |               0.730 (2,094) |                            0.9955, 0.9967 |
| `high-overlap` |     75 |          7.672 (11,250) |         1.286 (1,176) |                 0.804 (870) |                            0.9945, 0.9970 |
| `high-overlap` |    150 |         15.306 (22,500) |         2.673 (2,484) |                 0.873 (900) |                            0.9956, 0.9969 |
| `high-overlap` |    300 |         30.327 (45,000) |         5.262 (5,125) |                 1.035 (900) |                            0.9952, 0.9961 |

Which fast solver wins depends on overlap. When a customer hears from about one channel, a spent unit barely changes
other channels' gains, so lazy greedy's stale bounds stay tight. It needed 576 evaluations at budget 75, under a third
of stochastic greedy's, and was faster up to budget 150. When ten channels share each customer, every spent unit lowers
many cached bounds. Lazy greedy then made 5,125 evaluations at budget 300, against stochastic greedy's fixed 900, and
took 5.1 times as long. Stochastic greedy stayed within 0.55% of greedy's value on every seed.

The heap and the graph layout barely matter here. At budget 300, the binary heap took 0.798 ms on `low-overlap` and
5.296 ms on `high-overlap`. The k-ary heaps at arities 2, 4, and 8 were within 7% of it, because the heap never holds
more than 300 entries. Gain evaluations dominate. Compressed sparse rows and adjacency lists were within 3% of each
other under full-scan greedy at budget 75 on both instances.

## Layout

`src/` holds the instance builder and objective, the shared gain oracle, the three solvers, the injected contracts, and
the one module naming knotkit structures. `fixtures/` records the simulation parameters. `__tests__/` holds the instance
simulator, the exact references, unit and dataset tests, and the benchmarks.

## License

[MIT](../../LICENSE). The ported algorithm comes from an MIT-licensed repository by the same author.

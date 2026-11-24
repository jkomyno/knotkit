# Budget allocation

Spread a budget of r units across advertising channels so that the expected number of customers reached is as large as
possible. Each unit on channel `s` reaches customer `t` independently with probability `p_st`. The objective
`f(x) = Σ_t 1 − Π_s (1 − p_st)^{x_s}` is monotone and DR-submodular on the integer lattice: a channel's next unit is
worth less as more units are spent, but a second unit on one channel can still be the best move. This private workload
compares full-scan greedy, lazy greedy over an injected `knotkit/heap` max-heap, and stochastic greedy over injected
`knotkit/prng` randomness. It checks them against the exact optimum, enumerated on small instances, and measures how far
they are from optimal with an upper bound from the objective's concave relaxation and a branch-and-bound search built on
it.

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
import { splitmix32 } from 'knotkit/prng'
import {
  Budget,
  GAIN_HEAP_PRESETS,
  INSTANCE_GRAPH_PRESETS,
  branchAndBoundAllocation,
  budgetAllocationInstance,
  lazyGreedyAllocation,
  relaxationBound,
  stochasticGreedyAllocation,
} from './src'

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
const budget = Budget.make(2)
const lazy = lazyGreedyAllocation(GAIN_HEAP_PRESETS.binary)(instance, budget)
// lazy.picks is [0, 0]: the second unit on channel 0 is worth 0.21875, more than channel 1's 0.125
const sampled = stochasticGreedyAllocation(splitmix32(1))(instance, budget)
const exact = branchAndBoundAllocation()(instance, budget)
// exact.optimal is true and exact.value equals lazy.value: greedy is optimal here
const { upperBound } = relaxationBound(instance, budget)
// lazy.value / upperBound is a lower bound on greedy's ratio to the optimum
```

Every solver returns the units per channel, the channel of each spent unit in order, the value from the definition, and
the number of marginal-gain evaluations. Solvers spend the whole budget unless every channel reaches its bound.
`budgetAllocationInstance` throws `BudgetAllocationInvalidInputError` with `INVALID_INSTANCE` for invalid counts,
bounds, endpoints, or edge probabilities. Construct a budget once with `Budget.make`. It accepts nonnegative safe
integers and throws the same error with `INVALID_BUDGET` otherwise.

Construct optional solver settings at the caller's input boundary, for example
`relaxationBound(instance, budget, { iterations: IterationLimit.make(2000) })`. Both bound solvers accept
`IterationLimit` and `RelativeTolerance`. Branch and bound also accepts `NodeLimit`, and stochastic greedy accepts
`Epsilon`. The limit constructors require positive safe integers, relative tolerance accepts `[0, 1)`, and epsilon
accepts `(0, 1)`. Each constructor throws `BudgetAllocationInvalidInputError` with `INVALID_OPTIONS` for an invalid
value. Omit an option to use the solver's default.

### Terminal demo

Compare how many people each solver expects to reach and what it costs to find that split.

```sh
bun run demo:problem:budget-allocation
```

![Left: reach below the certified best at each even budget. Full-scan and lazy greedy are 0% short at every budget. Stochastic greedy over seeds 0 to 19 is drawn as its median with a band from the best to the worst seed: the median is at most 2.17% short, at 12 units, and the worst seed is 10.75% short, at 6 units. Right: at 16 units, lazy greedy takes 13.9 microseconds, stochastic greedy 14.1, and full-scan greedy 22.9, while branch and bound takes 716 milliseconds to certify the optimum.](./figures/reach-and-time.png)

The left panel sweeps even budgets from zero to 16 units on `saturating-0` and plots how far each heuristic falls below
the certified optimum. Lazy greedy matches it at each budget, so its line stays at zero. At 16 units there are 1,384,623
feasible splits across 16 channels, and the best reaches 59.37 customers in expectation. Full-scan greedy spends the
same units as lazy greedy, so the two lines coincide. Stochastic greedy runs from seeds 0 to 19 at each budget, the
seeds of the quality table below. At 16 units the median seed reaches 99.69% of the optimum and the worst 97.77%; at 6
units one seed falls 10.75% short. The exact problem includes maximum coverage as a special case. Give each channel a
one-unit cap and set each reach probability to one to recover the problem of choosing sets that cover the most people.
Exact optimization is NP-hard, and branch and bound can visit exponentially many nodes.
[Budget allocation model](https://www.cs.tau.ac.il/~nogaa/PDFS/influence0.pdf)

The time panel compares the methods at 16 units. The demo reads it from the
[recorded benchmark run](./__tests__/bench/results.json): the median of the p50 solve times from three Bun 1.4.4
processes on an Apple M1 Pro running macOS 14.4.1. Each row warms up twice and times ten solves, with instance setup
outside the timer, and stochastic greedy is timed from seed 42. Re-record every row from this directory with
`bun run bench:record`.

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
  `knotkit/sampling` and splits them into batches of `max(⌊ln(1/ε) · n / r⌋, 1)`. Each batch spends one unit on its best
  gain. The default `ε = 1/(4n)` is upstream's. [Implementation](./src/stochastic-greedy-allocation.ts)

## Bounds and exact search

Budget allocation is NP-hard, so the enumerated optimum only reaches tiny instances. Two tools measure the solvers on
larger ones.

- **`relaxationBound(instance, budget, options?)`** certifies an upper bound on the optimum. With
  `a_st = −ln(1 − p_st)`, the objective is `Σ_t 1 − exp(−Σ_s a_st x_s)`, a concave function of `x` that equals the
  objective at every integer point. An edge with `p_st = 1` has no finite rate, so its units enter linearly and the
  customer's term is capped at one, which stays concave and exact at integer points. Frank–Wolfe ascends it over
  fractional allocations within the bounds and the budget. Its linear step fills the budget along the largest gradients,
  so it needs only a sort, and its line search has closed-form first and second derivatives. Every iteration certifies
  `F(x) + g · (v − x)`, the Frank–Wolfe duality gap (Jaggi, ICML 2013), plus an allowance for floating-point rounding. A
  concave function lies below its supergradient planes, so stopping early loosens the bound and never invalidates it.
  The capped terms are not smooth, so with certain edges the ascent can stall and leave the bound loose.
  [Implementation](./src/internal/frank-wolfe.ts)
- **`branchAndBoundAllocation(options?)`** searches per-channel unit ranges depth first, starting from greedy's
  allocation. Each node solves the relaxation over its range, prunes when the bound does not beat the incumbent's value
  by more than the relative `tolerance`, passes the tighter of its own and its parent's bound to its children, rounds
  the fractional point down and completes it with unit greedy, and splits the most fractional channel's range. It
  returns the best allocation, an upper bound, the node count, and `optimal`, which is true when every node closed. A
  search stopped by `nodeLimit` reports the largest open bound instead.
  [Implementation](./src/branch-and-bound-allocation.ts)

Both count a gradient pass over one channel's edges as one evaluation, the same cost as a marginal gain.

## Injected layouts

Lazy greedy takes a `GainHeapFactory`, and `GAIN_HEAP_PRESETS` supplies `knotkit/heap`'s binary max-heap and its k-ary
max-heap at arities 2, 4, and 8. The keys are local labels, as in `problems/mst`, because `KHeapKind` does not encode
arity. An instance stores its influence edges through an `InstanceGraphFactory`. `INSTANCE_GRAPH_PRESETS` keys
`knotkit/graph`'s compressed sparse rows and adjacency lists by `GraphKind`. The adjacency matrix is left out because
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
  does;
- the relaxation bound, at any iteration count from 1 to 40, is at least the enumerated optimum;
- branch and bound finds the enumerated optimum and proves it.

Branch and bound also matches greedy on generated instances where no two channels share a customer, since greedy is
optimal for a separable concave objective. On one broad channel against two narrow ones, it finds the 18 customers that
greedy's 15 miss. A search stopped by its node limit still reports a bound above the optimum.

On the two simulated instances, the dataset test checks lazy greedy against full-scan greedy for every heap, graph
layout, and budget. It pins each value and evaluation count, and requires stochastic greedy to stay within 1% of greedy
on 10 seeds. It pins the relaxation bound after 2,000 iterations and requires greedy to reach 99.3% of it. On a
`saturating` family of ten smaller instances, it requires branch and bound to prove every optimum at budgets 8 and 16.
Node counts are not pinned, because Bun and Node round `exp` and `log1p` differently and the search branches on those
values. [Conformance](./__tests__/dataset/conformance.test.ts) · [Solver properties](./__tests__/unit/solvers.test.ts)

### Formal verification

Run `bun run check:structures budget-allocation` from the repository root to check the branch-and-bound certificate. One
broad channel reaches every customer with probability 1/2. Each of two specialist channels reaches its own customers
with probability 7/8. The channels can receive 2, 1, and 1 units respectively. Starting with one customer per
specialist, the checker explores every history of adding up to two more customers to either specialist.

For each history the replay calls the public solver on both graph layouts with budgets 0 through 4, node limits 1, 3,
and 32, one Frank–Wolfe iteration per node, and zero relative tolerance. TLA+ enumerates all feasible allocations and
evaluates them independently in integer multiples of 1/32. It checks the returned units and value, that the upper bound
covers every feasible score, and that a run reporting optimality attained the best score. A run that stops early must
have spent its node limit. A limit of 32 must finish the search.

The initial two-customer instance already distinguishes an incumbent from a certificate. At budget 2 and node limit 1,
the solver returns 1.5, while allocating one unit to each specialist yields 1.75. Replacing the reported upper bound
with the incumbent in a scratch checkout fails the model on this empty history. The check covers these finite inputs and
the public result. A general proof of the floating-point relaxation would require different evidence.
[Model](../../verification/models/BudgetAllocation.tla) · [Solver replay](../../verification/budget-allocation.mjs)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun run bench:record`. It runs the suite in three fresh processes and writes each row's p50
per process to [`__tests__/bench/results.json`](./__tests__/bench/results.json). Both instances use SplitMix32 seeds
from 20261119, with bounds drawn from 10 to 50. `low-overlap` has 300 channels, 6,000 customers, and 7,763 edges, about
1.3 channels per customer. `high-overlap` has 150 channels, 1,500 customers, and 14,918 edges, about ten channels per
customer. Each row uses 5 warmups and 30 measured runs. Times are milliseconds per solve, taking the median p50 of three
fresh Bun 1.4.4 processes on an Apple M1 Pro. Stochastic greedy uses seed 20261119. `bun run quality` prints the value
table. [Timed cases](./__tests__/bench/budget-allocation.bench.ts) · [Quality report](./__tests__/bench/quality.ts)

| Instance       | Budget | Greedy ms (evaluations) | Lazy ms (evaluations) | Stochastic ms (evaluations) | Stochastic / greedy, 20 seeds (min, mean) |
| -------------- | -----: | ----------------------: | --------------------: | --------------------------: | ----------------------------------------: |
| `low-overlap`  |     75 |          4.332 (22,500) |           0.271 (576) |               0.635 (2,052) |                            0.9967, 0.9979 |
| `low-overlap`  |    150 |          8.637 (45,000) |           0.437 (956) |               0.652 (2,052) |                            0.9957, 0.9971 |
| `low-overlap`  |    300 |         17.094 (90,000) |         0.753 (1,768) |               0.714 (2,094) |                            0.9955, 0.9967 |
| `high-overlap` |     75 |          7.784 (11,250) |         1.296 (1,176) |                 0.818 (870) |                            0.9945, 0.9970 |
| `high-overlap` |    150 |         15.256 (22,500) |         2.577 (2,484) |                 0.889 (900) |                            0.9956, 0.9969 |
| `high-overlap` |    300 |         30.248 (45,000) |         5.156 (5,125) |                 1.024 (900) |                            0.9952, 0.9961 |

Which fast solver wins depends on overlap. When a customer hears from about one channel, a spent unit barely changes
other channels' gains, so lazy greedy's stale bounds stay tight. It needed 576 evaluations at budget 75, under a third
of stochastic greedy's, and was faster up to budget 150. When ten channels share each customer, every spent unit lowers
many cached bounds. Lazy greedy then made 5,125 evaluations at budget 300, against stochastic greedy's fixed 900, and
took 5.0 times as long. Stochastic greedy stayed within 0.55% of greedy's value on every seed.

### Distance from the optimum

The relaxation bound shows that greedy is close to optimal on both instances, much closer than its worst-case guarantee
of `1 − (1 − 1/r)^r`, about 63%. After 2,000 Frank–Wolfe iterations, which take about one second per row:

| Instance       | Budget | Greedy value | Relaxation bound | Greedy / bound |
| -------------- | -----: | -----------: | ---------------: | -------------: |
| `low-overlap`  |     75 |      312.230 |          314.162 |         0.9938 |
| `low-overlap`  |    150 |      564.750 |          567.352 |         0.9954 |
| `low-overlap`  |    300 |      979.616 |          982.466 |         0.9971 |
| `high-overlap` |     75 |      797.563 |          799.701 |         0.9973 |
| `high-overlap` |    150 |    1,125.928 |        1,127.054 |         0.9990 |
| `high-overlap` |    300 |    1,370.387 |        1,370.852 |         0.9997 |

Greedy / bound is a lower bound on greedy's true ratio. The gap left over mixes greedy's loss with the relaxation's own
slack. Branch and bound is not run at this size: on exploratory instances with 48 and 64 channels and these low
probabilities, one search took 7 to 84 seconds.

The `saturating` family is small enough to search. It has 16 channels each reaching 3 to 15 of 160 customers, bounds
from 1 to 3, and upstream's unscaled probabilities from 0.1 to 1. Branch and bound proved the optimum on all ten
instances at both budgets, and greedy reached it every time. High probabilities loosen the relaxation, so the optimum
was between 91% and 99% of the bound. The search needed a median of 200 nodes at budget 8 and 257 at budget 16, with at
most 1,123. On `saturating-0`, greedy took 0.013 ms at budget 8 and 0.023 ms at budget 16, and branch and bound took
176.7 ms and 716.0 ms, as the median p50 of three processes with 10 measured runs each. In exploratory runs outside the
fixture, the search finished on 58 of 60 instances of this shape at 16 and 20 channels, and greedy fell short of the
optimum on 2 of them, by at most 0.13%.

### Layout sensitivity

The heap and the graph layout matter little here. At budget 300, the binary heap took 0.743 ms on `low-overlap` and
5.081 ms on `high-overlap`. The k-ary heaps at arities 2, 4, and 8 were 9% to 16% slower on `low-overlap` and within 4%
on `high-overlap`, where gain evaluations dominate. The heap never holds more than 300 entries. Compressed sparse rows
and adjacency lists were within 3% of each other under full-scan greedy at budget 75 on both instances.

## Layout

`src/` holds the instance builder and objective, the shared gain oracle, the three solvers, the injected contracts, and
the one module naming knotkit structures. `src/internal/frank-wolfe.ts` holds the relaxation that the bound and branch
and bound share. `fixtures/` records the simulation parameters. `__tests__/` holds the instance simulator, the exact
references, unit and dataset tests, and the benchmarks.

## License

[MIT](../../LICENSE). The ported algorithm comes from an MIT-licensed repository by the same author.

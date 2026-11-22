# `@knotkit/problem-tsp`

A deterministic evolutionary solver for symmetric Euclidean traveling-salesperson instances. It combines farthest
insertion with the public selection, permutation, sampling, and evolution contracts from `knotkit`.

This package is **private, never published, and never built**. It is a real workload for the reusable packages, not a
proposed public TSP abstraction.

## Origin

The problem is a port of
[`jkomyno/combinatorial-optimization-tsp` at commit `76c13d2`](https://github.com/jkomyno/combinatorial-optimization-tsp/tree/76c13d207cb52e7a3d2dfb1a90d490deb38856d5),
a project the author wrote as a university student. It contributes the educational structure: rounded `EUC_2D`
distances, a farthest-insertion seed, shuffled initial tours, tournament and exponential-rank parents, order crossover,
four permutation mutations, local improvement, and generation/stagnation budgets.

[`fixtures/`](./fixtures) holds all 25 benchmark instances copied from that repository: 20 synthetic `sim-grid-B-*`
grids from 10 through 100 cities in steps of five plus 200 cities, and the five `d198`, `d493`, `d657`, `d1291`, and
`d1655` drilling instances.

The port keeps TSP parsing, tours, heuristics, and local search inside this private problem. The reusable random and
evolutionary mechanics remain in their public domain-independent packages.

## Usage

Every stochastic run requires a caller-owned `RandomSource` and explicit budgets. Reusing the same instance, options,
and seed replays the same generations.

```ts
import { splitmix32 } from 'knotkit/prng'
import { LocalSearchAttempts, tspEvolution, tspInstance } from './src'

const instance = tspInstance('square', [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
])

const solver = tspEvolution(instance, {
  random: splitmix32(42),
  populationSize: 20,
  offspringSize: 40,
  tournamentSize: 4,
  crossoverRate: 0.8,
  mutationRate: 0.4,
  maxGenerations: 200,
  maxGenerationsWithoutImprovement: 50,
  localSearchInterval: 5,
  localSearchAttempts: LocalSearchAttempts.make(8),
})

const result = solver.run()
result.bestTour // frozen, starts with city 0
result.bestCost
```

`parseTspInstance(text)` accepts TSPLIB documents with `TYPE: TSP`, `EDGE_WEIGHT_TYPE: EUC_2D`, and at least three
finite coordinates. Headers may appear in any order. Parsed labels must cover `1..DIMENSION` exactly once and become
dense zero-based indices.

### Terminal demo

Use the cost curve to see how selection improves a tour before the budget ends.

```sh
bun run demo:problem:tsp
```

![Left: at generation 5 all 20 tours in the population first cost the same, and the best tour improves once, at generation 10, from 6,670 to 6,563. Right: the 50-city tour, with the two edges that improvement swapped.](./figures/tour-convergence.png)

On the [50-city grid](./fixtures/sim-grid-B-050.tsp), the mean drops from 32,366, and at generation 5 every tour in the
population first has the same cost. The best tour improves once, at generation 10, when local search swaps two edges and
cuts its cost from 6,670 to 6,563. The run uses seed 42 and stops after 40 generations when the stagnation budget runs
out. [Generation policies](#policies-and-generations)

## Instances, tours, and the constructive seed

`TspInstance` and `Tour` are immutable serializable data. A tour is a full city permutation; no cost is cached in its
array. `tourCost` validates the permutation, includes the closing edge, and uses the TSPLIB distance
`Math.round(Math.hypot(dx, dy))`. Every generated tour is rotated to city zero, while its reverse remains a distinct
candidate.

`farthestInsertion` starts from the lowest-index farthest pair. It maintains each unvisited city's nearest distance to
the current circuit, selects the farthest city with a lower-index tie break, then inserts it at the lowest-delta edge
with an earlier-edge tie break. This takes O(n²) time and O(n) auxiliary space.

The initial population contains that tour and shuffled copies of its suffix, so city zero never moves.

## Policies and generations

The frozen preset tables are the shared inventory for tests and benchmarks:

| Table                      | Presets                                              |
| -------------------------- | ---------------------------------------------------- |
| `PARENT_SELECTION_PRESETS` | `tournament`, `exponentialRank`                      |
| `MUTATION_PRESETS`         | `swap`, `leftRotation`, `rightRotation`, `inversion` |
| `LOCAL_SEARCH_PRESETS`     | `disabled`, `sampledBestOfFour`                      |

The default solver uses tournament parents, order crossover, inversion mutation, sampled best-of-four local descent, and
elitist rank-weighted `(mu, lambda)` survivor selection. Parent selection is with replacement. Survivor selection is
without replacement.

`populationSize` is an even count of at least 2. Survivors are drawn without replacement from `-rank` log-weights, which
stay finite at every rank, so every candidate remains an eligible survivor and any even population the offspring budget
can cover is valid. Parent selection is separate and still needs finite weights: the `exponentialRank` preset draws with
replacement from `Math.exp(-rank)`, which underflows to zero past rank 745, so in a population above 746 the
worst-ranked candidates win no parent draws. The default `tournament` preset is unaffected.

Each offspring receives one independent mutation decision. A selected mutation samples one ascending pair from nonzero
positions. On an enabled local-search generation, every offspring receives exactly `localSearchAttempts` sampled pairs;
each attempt scores all four immutable mutations and accepts only a strict cost improvement. Each move rewrites a
bounded set of edges, so an attempt is scored by closed-form cost deltas and only an accepted move builds a new tour.

After rank-weighted survivor selection, the previous best-so-far is inserted only when no equal tour survived and it is
strictly cheaper than the actual worst survivor. Equal-cost candidates retain the first best-so-far.

`snapshot()`, `step()`, and `run()` return frozen `TspGeneration` records containing best, generation-best, mean, worst,
stagnation, and per-generation operator counts. Generation zero reports zero operators. `run()` stops at the first
generation or stagnation budget, and `step()` then throws `TspInvalidInputError` with code `EVOLUTION_COMPLETE`.

## Corrected source contracts

The pinned source remains the reference implementation, not a correctness oracle. This implementation makes the
following behavior explicit:

- Weighted sampling retains the largest logarithmic keys. The source
  [builds `log(r) / weight` keys and extracts a min-priority queue](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/sampling.h#L155-L188);
  `knotkit/sampling` implements the Efraimidis–Spirakis direction directly.
- Constrained pairs, when needed by the public sampling package, are uniform over every valid pair. The source's
  [window sampler clips high endpoints](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/sampling.h#L102-L132);
  the TSP policy uses uniform nonzero pairs and carries no clipped-window distribution.
- Crossover occurs when `draw < crossoverRate`, matching the
  [parameter contract](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/MetaHeuristicsParams.h#L8-L11).
  The source's
  [sequential comparison uses `>=`](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/mating.h#L29-L47).
- `mutationRate` is one decision per offspring, matching the
  [parameter comment](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/MetaHeuristicsParams.h#L3-L6).
  The source instead
  [draws a probability per position and pairs selected indices](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/TSPSolver.h#L67-L113).
  Every nonzero position can participate now.
- Elitism replaces the actual worst survivor only when the prior elite is better and absent. The source
  [compares its best survivor, then swaps a fixed slot](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/TSPSolver.h#L166-L186).
- Local search runs when the next one-based generation is divisible by `localSearchInterval`. The source's
  [stagnation remainder condition](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/TSPSolver.h#L262-L270)
  runs on the other 19 remainder values.
- Right rotation uses immutable array operations. The source
  [copies an overlapping range forward](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/mutation.h#L34-L47).
- Randomness and stop budgets are injected. The source
  [seeds `mt19937` from `random_device` and exposes a volatile stop flag](https://github.com/jkomyno/combinatorial-optimization-tsp/blob/76c13d207cb52e7a3d2dfb1a90d490deb38856d5/ex2-metaheuristic/TSPSolver.h#L235-L251);
  this solver has no clock, timeout thread, or implicit seed.

## Correctness

Run each evidence set independently:

```bash
bun --bun run --filter @knotkit/problem-tsp test:unit
bun --bun run --filter @knotkit/problem-tsp test:integration
bun --bun run --filter @knotkit/problem-tsp bench
```

The unit suite checks parser failures, immutable tour costs, farthest-insertion tie breaks and quadratic work, every
policy preset, exact operator draws, survivor elitism, local-search cadence, stop budgets, deterministic replay, and
generated invariants. A test-only brute-force enumerator and a separate Held–Karp subset dynamic program agree on
generated instances up to seven cities; direct generated tour costs are also recomputed independently of production
operators.

The integration suite pins the complete 25-file inventory, representative SHA-256 hashes, source names, and dimensions.
Held–Karp independently confirms optimum 3533 for `sim-grid-B-010` and 4235 for `sim-grid-B-015`. With seed `0`,
population 20, offspring 40, and the explicit 200-generation/50-stagnation budget from the usage example, the solver
reaches 3533 on the 10-city instance. Every fixture also receives a three-generation replay check for valid tours,
finite metrics, and non-worsening best-so-far.

## Benchmarks

The benchmark fixes seed `0x5eed`, population 20, offspring 40, tournament size 4, crossover rate 0.8, and mutation rate
0.4. Policy rows construct a fresh population and execute one generation on `sim-grid-B-050`, with local search
disabled. Every parent-selection preset is compared under the same inversion mutation, and every mutation preset under
the same tournament selection. Complete-run rows use identical policies and budgets—at most 20 generations, 10 stagnant
generations, local search every five generations, and four attempts—on the 10- and 50-city fixtures. No row is
timeout-limited and no timing is a correctness threshold.

These figures are historical. Re-run `bun --bun run --filter @knotkit/problem-tsp bench` on the target hardware before
using them for a runtime decision. Times are arithmetic means in milliseconds; lower is better. The short 20-sample
policy rows, especially tournament selection, have enough noise to support bounded cost comparisons only; its run-to-run
spread exceeds the difference between any two policy rows, so do not read a ranking into them. The complete-run rows are
tight and did move: delta-scored local search roughly halved both.

### One generation on 50 cities

| Policy axis      | Preset            | Mean (ms) |
| ---------------- | ----------------- | --------: |
| Parent selection | `tournament`      |     1.942 |
| Parent selection | `exponentialRank` |     1.195 |
| Mutation         | `swap`            |     1.116 |
| Mutation         | `leftRotation`    |     1.104 |
| Mutation         | `rightRotation`   |     1.024 |
| Mutation         | `inversion`       |     1.089 |

### Bounded complete runs

| Fixture          | Mean (ms) |
| ---------------- | --------: |
| `sim-grid-B-010` |     2.784 |
| `sim-grid-B-050` |     6.947 |

These results describe one machine, two synthetic instances, one seed, and fixed work budgets. They do not rank solution
quality or predict other instance families.

## Layout

```text
fixtures/    25 benchmark instances copied from the source repository
src/         parser, tours, heuristic, injected policies, solver, records, and errors
__tests__/
  support/   lazy fixture loading plus independent exact oracles
  unit/      examples, regressions, and fast-check properties
  dataset/   fixture inventory, exact optima, and bounded replay
  bench/     fixed-generation policy rows and bounded complete runs
```

## License

[MIT](../../LICENSE).

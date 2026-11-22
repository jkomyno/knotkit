# Bit-width allocation

Given a storage limit and predicted losses at several precisions, choose one bit width per layer. A one-bit upgrade to a
large layer can consume enough storage for two smaller upgrades. Compare exhaustive search, greedy upgrades, and exact
dynamic programming on the same tables.

## Origin

Equation 3 of NariQ charges each layer its parameter count times its selected width, plus fixed storage for the model.
The paper estimates per-layer losses from calibration and uses a discretized budget with an exact final cost check. This
exercise starts with supplied losses and keeps reachable costs in integer bits. Its optimum is for the sum of those
losses. The paper's agent benchmarks measure the resulting model separately.
[NariQ, §2](https://arxiv.org/html/2611.26157v1#S2)

The [quantized dot product](../quantized-dot-product/README.md) demonstrates arithmetic once the precision is fixed. The
[budget-allocation problem](../budget-allocation/README.md) allocates equal-cost units of advertising spend.

## Usage

```ts
import { allocationProblem, BitCount, dynamicAllocation, greedyAllocation } from './src/index'

const layers = [
  {
    parameters: 4,
    options: [
      { width: 2, loss: 9 },
      { width: 3, loss: 0 },
    ],
  },
  {
    parameters: 3,
    options: [
      { width: 2, loss: 6 },
      { width: 3, loss: 0 },
    ],
  },
  {
    parameters: 3,
    options: [
      { width: 2, loss: 6 },
      { width: 3, loss: 0 },
    ],
  },
]
const problem = allocationProblem(layers, BitCount.make(5))
const budget = BitCount.make(31)
greedyAllocation(problem, budget) // widths [3, 2, 2], 29 bits, loss 12
dynamicAllocation(problem, budget) // widths [2, 3, 3], 31 bits, loss 9
```

The two-bit baseline costs 25 bits including the five fixed bits. With six bits left, greedy spends four to save nine
loss units. Spending three bits on each of the other layers saves twelve. The returned widths follow input layer order
and the bit count includes overhead. Every solver returns `undefined` if even the cheapest assignment exceeds the
budget.

### Terminal demo

From the repository root, run

```sh
bun run demo:problem:bit-width-allocation
```

The demo runs greedy upgrades and exact dynamic programming on the 48-layer fixture. Loss is measured relative to the
exact optimum. The paired mean solve times come from the [benchmark below](#benchmarks) on Bun 1.4.4 and Apple M1 Pro.
The figure also sweeps 42 storage budgets across the 48-layer model's whole range: greedy matches the optimum at 20 of
them and is never more than 1.25% worse.

![Left: greedy's predicted loss above the optimum at 42 budgets on the 48-layer model, zero at 20 of them, at most 1.25%, and 0.157% at the 2,064-bit fixture budget. Right: greedy solves in 560 microseconds against 5.56 milliseconds for dynamic programming.](./figures/allocation-quality-and-time.png)

On the three-layer fixture greedy matches the exhaustive optimum at every feasible integer budget from 25 through 35
bits except 31. There, greedy leaves two bits unused and incurs three extra loss units.

![The exhaustive optimum's predicted loss as a step function of the three-layer storage budget. Greedy differs only at 31 bits, where widths 3, 2, 2 use 29 bits for loss 12 against the optimum's widths 2, 3, 3 for loss 9.](./figures/three-layer-budget.png)

## Allocation methods

| Method                 | How it chooses                                                                                                                                                                     | When to use it                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `exhaustiveAllocation` | Enumerates all tuples, checks their total cost and retains the feasible tuple with least loss.                                                                                     | Small tables where an independent oracle is affordable.                                         |
| `greedyAllocation`     | Starts at minimum widths. At each step, considers every affordable upgrade and takes the largest loss reduction per extra bit. Ties go to the first layer, then the smaller width. | Tight latency limits when an approximate loss is acceptable. It can skip an intermediate width. |
| `dynamicAllocation`    | After each layer, keeps one minimum-loss prefix at each reachable bit count, with a link to its predecessor.                                                                       | Exact solutions when the number of distinct reachable costs is manageable.                      |

Both exact solvers prefer lower total cost at equal loss. Equally good assignments at the same cost can differ. For L
layers with at most K options each, enumeration takes O(L × Kᴸ) time and O(L) working space. Greedy takes O((U + 1) × L
× K) time for U accepted upgrades and O(L) space. With at most R reachable costs at any layer, the dynamic program takes
O(L × K × R) expected time with hash maps and O(L × R) space including reconstruction. R is at most the available
integer budget plus one. Full-model budgets can make exact search impractical.

## Correctness

A prefix of higher loss at the same cost cannot improve any continuation because future choices add the same costs and
losses to either prefix. This permits the dynamic program to discard it. At the final layer each surviving path contains
exactly one width per layer.

Seeded property tests compare the result with enumeration on 300 generated instances, including unordered choices,
nonmonotone losses, ties, and infeasible budgets. They recompute the cost and loss from each solver's returned widths.
Dataset tests pin the fixture inventory and measured allocations.

```sh
bun --bun run test
```

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

Mean wall time per allocation on Apple M1 Pro and Bun 1.4.4. Preparation is outside the timed section. The two generated
fixtures use SplitMix32 seed 26157. Each layer offers widths 2, 3 and 4 with synthetic losses in the ratio 16:4:1. The
storage limit allows 2.75 bits per parameter, rounded down, plus 13 fixed bits. The trap uses the hand-worked example
above.

| Layers | Budget (bits) |           Exhaustive |    Greedy |   Dynamic | Greedy loss | Optimal loss |
| -----: | ------------: | -------------------: | --------: | --------: | ----------: | -----------: |
|      3 |            31 |            0.0013 ms | 0.0014 ms | 0.0015 ms |          12 |            9 |
|      9 |           252 |            3.6329 ms | 0.0273 ms | 0.0714 ms |        2172 |         2172 |
|     48 |          2064 | omitted (3⁴⁸ tuples) | 0.5601 ms | 5.5649 ms |        9583 |         9568 |

On nine layers the greedy allocation also attained the optimum. On 48 it used 2063 bits, one below the limit, and lost
15 more units than the exact allocation. These are synthetic predicted losses. Assessing changes in model accuracy
requires calibration and evaluation data.

```sh
bun --bun run bench --reporter=verbose
```

## Layout

- [Problem construction](./src/problem.ts) and [three solvers](./src/solvers.ts)
- [Fixture specifications](./fixtures/workloads.json) and [benchmarks](./__tests__/bench/allocation.bench.ts)

## License

[MIT](../../LICENSE)

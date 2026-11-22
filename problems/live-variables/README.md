# Live variables

Which values must a compiler keep at each block boundary? On a loop header that can enter its body or return a result,
the header needs the guard, the value the body will read, and the result the exit will return. This workload computes
those sets twice and measures how many blocks each schedule evaluates.

## Origin

WhilePlus defines the meaning of a loop by taking increasingly informative approximations. Here the approximation is a
set of known live variables for each block. A value is live if some path in the supplied control-flow graph reads it
before overwriting it. The graph can include paths that no actual execution takes.
[WhilePlus report, pp. 6–7](https://github.com/jkomyno/whileplus/blob/90e8f0105337e4430431a42db4fff13ae5044987/report.pdf)
· [Cornell's live-variable equations](https://www.cs.cornell.edu/courses/cs4120/2023sp/notes/livevar/)

## Usage

```sh
bun run demo:problem:live-variables
bun run demo:figures demo:problem:live-variables
```

The demo adds straight-line blocks before the four-block loop in the fixture. It compares every entry and exit set and
counts one evaluation each time a solver visits a block to update those sets. On the 256-block input, full sweeps
evaluate 768 blocks and the worklist evaluates 258. Both schedules start in the same descending block order.

In the fixture, block 0 assigns variable 1. The header tests variable 0, the body reads variable 1 and assigns variable
2, and the exit returns variable 2. All three variables are live on entry to the header: the loop can exit before the
first assignment to variable 2. After the initial visits, only the body and the header need a second look. The full
sweep makes a third pass over every block to confirm convergence.

![Evaluations per block as the graph grows from 4 to 256 blocks on a log axis. Full sweeps stay at 3. The predecessor worklist falls from 1.5 to 1.01, or 258 evaluations for 256 blocks.](./figures/block-evaluations.png)

From this workspace, pass one row per basic block. Successor IDs are row indices. Variable IDs are unsigned 32-bit
integers. Put a variable in `uses` if the block reads its incoming value, and in `defines` if the block assigns it. For
`x = x + 1`, include `x` in both sets.

```ts
import { prepareControlFlow, worklistLiveness } from './src'

const flow = prepareControlFlow([
  { uses: [], defines: [0], successors: [1] }, // x = 1
  { uses: [0], defines: [], successors: [] }, // return x
])
const { liveIn, liveOut } = worklistLiveness(flow)
Array.from(liveIn[0]) // []
Array.from(liveOut[0]) // [0]
```

## Injected layouts

`prepareControlFlow` accepts graph, bitset and deque factories. The default uses compressed sparse rows for both
neighbor directions, dense bitsets for variable sets, and a numeric deque for pending blocks. Both solvers reuse the
prepared graph and allocate fresh analysis state on each call.

## Correctness

```text
OUT[b] = union of IN[s] for every successor s of b
IN[b]  = USE[b] ∪ (OUT[b] − DEF[b])
```

Both solvers start with empty sets and apply these equations in place. A terminal block has an empty exit set. The
analysis covers disconnected components and self-loops. The full sweep repeats all blocks until a pass adds no entry
facts. The FIFO worklist initially contains every block. When an entry set grows, only predecessors can need another
visit. Pending blocks appear in the queue once. Exit sets are updated even when a definition stops a new fact from
reaching the entry.

The sets grow monotonically under inclusion. Starting from the empty sets gives the least fixed point. With `B` blocks
and `V` distinct variables, there are at most `B × V` successful additions to entry sets. This bounds fact growth. A
block evaluation may add several facts or none.

The pinned diamond and loop fixtures check exact sets. Seeded property tests check whether a read is reachable before a
definition for each variable, independently of either solver. The
[bounded TLA+ model](../../verification/models/LiveVariables.tla) checks every directed graph on two blocks with one
variable, including all choices of uses and definitions. Swapping predecessors for successors in the worklist fails on
mask 20. With just the edge `1 → 0` and a read in block 0, both the entry and exit of block 1 must contain the variable.

```sh
bun --bun run --filter @knotkit/problem-live-variables test
bun run check:structures live-variables
```

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

| Blocks | Full-sweep evaluations | Worklist evaluations | Evaluations saved |
| -----: | ---------------------: | -------------------: | ----------------: |
|      4 |                     12 |                    6 |                 6 |
|     64 |                    192 |                   66 |               126 |
|    256 |                    768 |                  258 |               510 |

The benchmark runs on deterministic fixtures without a random seed. The property-test seed is 4613. Measured on an Apple
M1 Pro with Bun 1.4.4. Timed runs include fresh live sets and queue storage, with the graph and input bitsets prepared
outside the timed body. The comparison above uses exact work counts. Elapsed time also depends on the cost of each
bitset operation and queue maintenance. Graph shape and block order affect the savings. With no reads, each solver
visits every block once.

```sh
bun --bun run --filter @knotkit/problem-live-variables bench --reporter=verbose
```

## Layout

- `src/` contains CFG preparation, storage injection and the two schedules.
- `fixtures/` contains the block summaries and demo sizes.
- `__tests__/` contains the path oracle, pinned dataset checks and timed workloads.
- `demo.ts` produces the terminal demo and the figure.

## License

[MIT](../../LICENSE).

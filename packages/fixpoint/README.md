# `knotkit/fixpoint`

Resolve mutually dependent facts such as live variables in a loop or nullability in a recursive schema. Supply one
monotone equation per fact and the order in which facts grow. The solver starts at the least fact and revisits equations
when their inputs change.

## Install

```sh
npm install knotkit
```

Knotkit is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

After resolving references, suppose schema `A` accepts null if `B` accepts it or a concrete null branch exists. Schema
`B` accepts null if `A` accepts it. Query `B` and the solver follows both references.

```ts
import { solveLeastFixpoint } from 'knotkit/fixpoint'

type Definition = 'A' | 'B' | 'allowNull'

const result = solveLeastFixpoint<Definition, boolean>({
  roots: ['B'],
  bottom: false,
  lessThanOrEqual: (left, right) => !left || right,
  maxEvaluations: 12,
  equations: [
    {
      id: 'A',
      dependencies: ['B', 'allowNull'],
      evaluate: (read) => read('B') || read('allowNull'),
    },
    { id: 'B', dependencies: ['A'], evaluate: (read) => read('A') },
    { id: 'allowNull', dependencies: [], evaluate: () => true },
  ],
})

if (result.status === 'converged') {
  console.log(result.facts.get('B')) // true
}
```

Change the concrete branch to return `false`. Both schemas then stay at `false` even though `true` would also satisfy
the two reference equations. Leastness selects the answer supported by the inputs. For schema operators such as negation
or exactly-one matching, check monotonicity before expressing recursion with this solver.

For backward liveness, each block reads the entry sets of its successors. Take their union, remove the variables defined
in the block, then add the variables read before a definition there. The empty set is bottom, and subset inclusion is
the order. Pass all blocks as roots when you need facts for every block, including disconnected ones.

## API

| Name                          | Contract                                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `solveLeastFixpoint(options)` | Solve the dependency closure of `roots` in a deterministic order.                                                                                     |
| `Equation<Id, Fact>`          | A unique string or number `id`, its declared `dependencies`, and a synchronous `evaluate(read)`.                                                      |
| `FixpointOptions<Id, Fact>`   | Equations, roots, a least fact `bottom`, the fact order `lessThanOrEqual`, a nonnegative safe integer `maxEvaluations`, and an optional `trace` sink. |
| `FixpointResult<Id, Fact>`    | `converged` carries the evaluation count and a read-only map of reached facts. `budget-exhausted` carries the count alone.                            |
| `FixpointStep<Id>`            | A trace record with the evaluated `id`, whether it `changed`, and the IDs newly `enqueued`. Pass an array as the trace sink.                          |

Treat all facts as immutable. The solver shares the supplied bottom and retains facts returned by the evaluator. Supply
a pure order and pure monotone evaluators. If both comparisons succeed, the solver keeps the previous fact. Equivalent
facts must be interchangeable in every evaluator. The solver accepts a result at exactly the budget when no work
remains. An empty root list converges with zero evaluations.

## Errors

| `FixpointInvalidInputError` code | Condition                                                            |
| -------------------------------- | -------------------------------------------------------------------- |
| `INVALID_EVALUATION_BUDGET`      | The evaluation limit is outside the nonnegative safe integers.       |
| `DUPLICATE_EQUATION`             | More than one definition has the same ID.                            |
| `UNKNOWN_ROOT`                   | A root has no equation.                                              |
| `UNKNOWN_DEPENDENCY`             | A reached equation declares a dependency with no equation.           |
| `UNDECLARED_DEPENDENCY`          | An evaluator reads an ID absent from its declared dependencies.      |
| `NON_ASCENDING_FACT`             | A computed fact is smaller than or incomparable to the previous one. |

Exceptions raised by caller callbacks propagate. The ascending-chain check detects violations along the path taken. The
caller is responsible for monotonicity over the whole domain.

## Performance

For `n` definitions, `r` root IDs, and `e` reachable dependency entries, setup takes expected `O(n + r + e)` time and
`O(n + e)` space. Each evaluation calls its evaluator once and compares the facts at most twice. Scheduling takes
expected `O(q + d)` time for `q` evaluations and `d` dependent visits, plus time spent in caller callbacks. An installed
trace sink can retain a record per evaluation. Set separate limits on graph construction and individual callbacks if
those costs need bounds.

From `packages/fixpoint`, run the benchmark against a root-first full sweep over a dependency chain.

```sh
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts
```

To compare solver revisions, run from the repository root with the baseline commit recorded in the
[paired timings](../../evidence/benchmarks/fixpoint-revisions.json). The harness checks trace, evaluation count, and
fact order before timing the untraced solves.

```sh
bun --conditions=@knotkit/source packages/fixpoint/evaluation/compare-revisions.ts 31ec78e
```

## How it works

The solver indexes the definitions and walks from the roots through their declared inputs, building reverse dependencies
before evaluating anything. Facts start at bottom. The initial queue follows breadth-first discovery order, with roots
and each equation's inputs in the order supplied. When a fact grows, its dependents go to the back in discovery order.
Each equation can have at most one pending visit, including an equation that depends on itself.

Facts stay below every fixed point: bottom does, and a monotone equation preserves that lower bound when evaluated
against the current facts. Once the queue is empty, every equation is stable, so the resulting fixed point is the least
one. Finite-height domains guarantee eventual convergence given enough budget. The budget also bounds iteration for
domains with infinite ascending chains.

A bounded model compares the public result against independent Boolean reachability on two vertices, including
self-loops and disconnected roots. Property tests compare larger, finite fact systems with repeated full sweeps.

## References

- [Clang's introduction to data flow analysis](https://clang.llvm.org/docs/DataFlowAnalysisIntro.html) explains the
  lattice, fixed point, and worklist for a control-flow graph.
- [Live variable analysis](../../problems/live-variables/README.md) gives the equations and a separate reachability
  oracle.

## License

[MIT](../LICENSE).

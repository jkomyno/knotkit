# `knotkit/e-graph`

[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/e-graph/)

Store several equivalent expressions over named operators. Declare an equality once and every enclosing expression sees
it. Choose a finite expression from the resulting class by assigning prices to operators.

## Install

```sh
npm install knotkit
```

`knotkit/e-graph` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { eGraph } from 'knotkit/e-graph'

const graph = eGraph()
const x = graph.add('x')
const plusZero = graph.add('+', [x, graph.add('0')])
const left = graph.add('sin', [x])
const right = graph.add('sin', [plusZero])

graph.equivalent(left, right) // false
graph.unite(x, plusZero) // the caller supplies x = x + 0
graph.equivalent(left, right) // true, by congruence
```

For an integer expression, supply a second equality and ask for two different representatives of the same class.

```ts continue
const product = graph.add('×', [graph.add('2'), x])
const sum = graph.add('+', [x, x])
graph.unite(product, sum)

// A printer counts occurrences of x.
graph.extract(product, (op) => Number(op === 'x')).operator // '×'
// A code generator charges five units for multiplication and one for every other operator.
graph.extract(product, (op) => (op === '×' ? 5 : 1)).operator // '+'
```

### Demo

`bun run demo:e-graph` runs both examples. The summary counts the nested pairs that one declared equality makes equal
six levels deep. The plot sweeps the local multiplication price and plots the cost extraction returns against the cost
of each candidate form. The units are illustrative operator prices.

![Extraction returns 2 × x while multiplication costs at most 3, where both forms tie at cost 5, and x + x above that.](./figures/extraction-switch.png)

## API

- `eGraph<Op extends string>()` creates an empty graph. String labels identify operators and literals. Children are
  ordered and arity is part of term identity. The caller owns the meaning and validity of each asserted equality.
- `add(operator, children?)` interns a term and returns an `EClass` handle. Children must already exist in this graph.
  The handle is opaque and valid only in the graph that minted it.
- `unite(a, b)` closes the asserted equality under substitution into every stored parent. It returns whether distinct
  classes merged. Existing handles remain valid. Later additions see every previous merge.
- `equivalent(a, b)` queries the current partition. `size` counts classes.
- `extract(root, price)` returns an `EGraphExpression` with `operator`, ordered `children`, and total `cost`. Supply a
  pure callback returning a finite nonnegative number. Each child occurrence contributes its cost, including repeated
  children. The object graph can share subtrees. Results are finite even if an equality creates a cycle. Equal-cost
  choices are deterministic for the same insertion and merge history. Among currently eligible alternatives of equal
  cost the earlier insertion wins.

## Errors

`EGraphInvalidInputError` carries `FOREIGN_CLASS` for a handle the graph did not mint, `INVALID_COST` for a negative or
nonfinite local price, and `COST_OVERFLOW` when even the cheapest tree exceeds the finite number range. Errors from a
caller's price callback propagate. Extraction reads a snapshot of the graph taken at the start of the call.

## Performance

Let `n` count stored terms and `m` count child occurrences. For bounded label lengths, adding a term reads its children
once and performs a union-find lookup per child. Equivalence takes amortized inverse-Ackermann time. An effective merge
scans all terms and child occurrences until a pass produces no unions. Each productive pass removes at least one class,
so there are at most `n` passes. Signatures include the operator text and the canonical child indices.

Extraction builds a snapshot and parent lists in linear space. It performs one union-find lookup per stored term and
child occurrence, then at most one heap insertion and removal per reachable term. The total is
`O((n + m) α(n) + n log(n + 1))` time excluding the caller's price function, and `O(n + m)` space.

Run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/e-graph`: it
compares extraction with a specialized minimum-cost recurrence for 32 nested doublings. The recurrence computes only the
score. Extraction also returns the expression.

## How it works

Hash-consing interns an operator with its canonical child classes. Union-find tracks explicit and inferred equalities.
After a merge, rebuilding the signature index discovers newly identical applications and unites their classes.

Extraction begins with leaves. Once every child of an application has a selected expression, that application becomes
eligible in a min-heap. Nonnegative prices ensure the first candidate removed for a class has minimum cost. Every
selected expression points to children selected earlier, which keeps the answer finite even when a cycle costs zero.

The [bounded TLA+ model](../../verification/models/EGraph.tla) compares all pairwise equalities, class counts, extracted
tree membership and minimum tree costs across 341 merge histories on four terms. Run `bun run check:structures e-graph`.
Property tests exercise mixed additions and merges with ordered binary children.

## References

- [Cole K, The e-graph data structure](https://www.cole-k.com/2023/07/24/e-graphs-primer/)
- [egglog](https://github.com/egraphs-good/egglog) and its
  [equality saturation tutorial](https://egraphs-good.github.io/egglog-tutorial/01-basics.html)
- [Hiromi Ishii, Optimizing Optimizations, Declaratively](https://arxiv.org/abs/2605.17884), §3, on choosing a readable
  expression using an application-specific cost.

## License

[MIT](../LICENSE).

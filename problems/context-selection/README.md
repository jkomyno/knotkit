# Context selection

`densityGreedyContextSelection` keeps a selection of messages or tool results within a hard token budget as candidates
arrive and expire. Callers supply token counts and a monotone submodular marginal-gain oracle.

## Demo

```bash
bun run demo:problem:context-selection
```

You have 600 tokens to keep evidence about a failing test. The search result takes 300 tokens. An earlier test log takes
600 tokens, and the demo assumes its text is already cached at one-tenth of the usual input price.

The chart compares what each run keeps when that log becomes available. Ignoring cache prices keeps the search result.
Using cache prices keeps the test log, which costs the same as 60 full-price tokens while using all 600 prompt tokens.
The saving is paid in gain: the log's marginal gain is 4, against 9 for the search result.

![Ignoring cache prices keeps the 300-token search result, with marginal gain 9, for 300 full-price tokens. Using cache prices keeps the 600-token earlier test log, with marginal gain 4, for 60 full-price tokens, five times less.](./figures/context-selection.png)

## Origin

PACMS uses lazy greedy over a facility-location objective with a token knapsack constraint. This selector uses an
injected objective and adapts density ranking to a sliding window. Refills can use a uniform candidate sample, following
the sampling idea in Lazier Than Lazy Greedy for cardinality-constrained selection.
[PACMS §3.1](https://arxiv.org/pdf/2606.20047) · [Lazier Than Lazy Greedy](https://arxiv.org/html/1409.7938v3)

## Usage

```ts
import { densityGreedyContextSelection } from './src'

type Evidence = { readonly id: string; readonly tokens: number; readonly topic: string }

const selection = densityGreedyContextSelection<Evidence>({
  budget: 2_000,
  windowWidth: 64,
  marginalGain: (item, selected) => {
    for (const other of selected) {
      if (other.topic === item.topic) {
        return 0
      }
    }
    return 1
  },
})

selection.insert({ id: 'search-1', tokens: 320, topic: 'request routing' })
selection.density('search-1') // 1 / 320
const context = [...selection]
selection.remove('search-1')
```

## Density, eviction, and cache cost

Density is marginal gain divided by effective tokens. When an arrival needs more room, the selector tentatively removes
the lowest-density selected items, recalculating their removal loss as the selection shrinks. The swap commits only if
the new item's density on the remaining selection strictly exceeds every removed item's density at removal. Evicted
items can still be selected during a refill while they remain in the window. Removing or expiring a selected item opens
space for a refill. Refills rank fitting candidates in a lazy heap, refreshing a stale root until it wins. Supply
`sampling: { random, sampleSize }` to limit scoring to one uniform sample per refill. A sampled refill may leave room
for candidates outside the sample. The online policy is a heuristic.

The window holds the latest `windowWidth` insertions, including items that lost the density comparison or exceeded the
budget. `remove(id)` deletes the candidate immediately and leaves its arrival position in the window. Queries return
`undefined` for absent IDs and report the removal loss for selected items. Iteration yields selected items in admission
order.

Omit `prefixCache` for raw-token density. With `prefixCache: { hitProbability, cachedTokenPrice }`, an item of `t`
tokens gets effective cost `t × ((1 − p) + p × r)`, using an estimated cache-hit fraction `p` at insertion and a
relative cache-read price `r`. The budget always counts all `t` tokens. The estimate prices each item independently.
Changing an earlier part of the prompt can also invalidate cached tokens later in the prompt. In the main experiments of
_Context Has a Price_, adding retrieved code raised total run cost by 33–42% at a tenth-price cache despite reducing
read and search commands. [Context Has a Price §§2, 4](https://arxiv.org/html/2611.22238v1)

## Correctness

Run `bun --bun run --filter @knotkit/problem-context-selection test:unit` from the repository root. Tests cover density
ordering with overlapping evidence, eviction, cache pricing, and token and window bounds across online updates.

## License

[MIT](../../LICENSE).

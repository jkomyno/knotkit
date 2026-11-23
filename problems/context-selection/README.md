# Context selection

`densityGreedyContextSelection` keeps a selection of messages or tool results within a hard token budget as candidates
arrive and expire. Callers supply token counts and a monotone submodular marginal-gain oracle.

## Demo

```bash
bun run demo:problem:context-selection
```

Three search hits answer how to enable a cache and which version it needs. Only 21 words fit, source labels included.
Each policy keeps a different pair of snippets.

- Rank and truncate fills all 21 words and cuts the version caveat.
- Gain per word takes the shorter overview and the caveat, then has no room for the setup rule.
- New query terms first keeps the setup rule and the version caveat in 19 words.

![Each dot represents one word. Only new query terms first keeps both the setup rule and version caveat, using 19 of 21 words. Text beyond the dashed line was left out.](./figures/evidence-packing.png)

Retrieval can lose evidence before packing starts. With only the top two hits, the release note never arrives, and no
policy keeps more than one of the two required passages.

![With the top two hits, the version caveat is gone before packing starts. All three policies keep only the setup rule.](./figures/evidence-packing-top-two.png)

BM25 retrieves the snippets from a fixed fixture, and all three policies get the same ranked candidates. Rank and
truncate takes the first 21 words. New query terms first picks the fitting snippet that adds the most uncovered query
terms. Gain per word divides the sum of BM25 relevance and new query terms by the snippet's rendered word count, then
compares its result with the best fitting single snippet. Both whole-snippet policies break score ties by retrieval
rank. A passage counts as kept when its normalized words appear together in order in the packed context. The comparison
counts words and matches terms lexically, so it needs no tokenizer model or reader.
[Answer-in-context diagnostic](https://arxiv.org/pdf/2607.00725#page=3)

### Streaming with cache prices

The same command also streams evidence about a failing test into a 600-token prompt. A 300-token search result arrives
first. Then a 600-token earlier test log arrives, and the demo assumes its tokens are already cached at 0.1× the full
input price.

Ignoring cache prices keeps the search result. Using cache prices swaps it for the test log. That fills all 600 prompt
tokens for an estimated price of 60 full-price tokens, against 300 for the search result. The log's marginal gain is 4,
against 9 for the search result.

![Cache pricing keeps the 600-token test log for an estimated 60 full-price tokens. The 300-token search result costs an estimated 300 full-price tokens. Marginal gain falls from 9 to 4.](./figures/context-selection.png)

In an interactive terminal, choose a scenario to preview the top-two or streaming figure instead of the default.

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

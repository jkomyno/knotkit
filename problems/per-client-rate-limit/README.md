# Per-client rate limit

Answer "may this client spend this weight now" for every client a trace names, without remembering every client forever.
This private workload replays one seeded per-client trace through all four `knotkit/rate-limit` kinds held in a bounded
`keyedRateLimitTable`, and through the fixed-window counter a server writes by hand: a `Map` from client key to
`{ windowIndex, used }`. It reports three things per preset — decisions per second, retained bytes per client, and the
most weight any one client was admitted inside one trailing window — and checks that last number against the promise
each kind documents.

## Origin

A per-key limit is the first state a server keeps about its clients, and the hand-written version is always the same two
fields in a `Map`. It is also unbounded: the `Map` grows with every key it has ever seen, so a flood of brand-new keys
turns the limiter into the memory exhaustion it was meant to prevent. `knotkit/rate-limit` answers that with
`keyedRateLimitTable`, which bounds the number of clients it tracks, forgets a client only once its meter would decide
the same as a fresh one, and applies the caller's table-full choice for a client it cannot hold.
[The package's contract](../../packages/rate-limit/README.md) ·
[The keyed table](../../packages/rate-limit/src/keyed-table.ts)

Every kind states the most weight it admits in one trailing window of the same width, and those four promises are what
this problem measures against real traffic: nothing here re-derives them. The two boundary shapes the trace replays come
from the arrival corpus that ships with the package, which is the traffic a trailing window is wrong about if it is
wrong at all. [Arrival corpus](../../packages/testing/src/arrival-schedules.ts)

## Usage

```ts
import { scriptedClock } from 'knotkit/testing'
import { CLIENT_DECIDER_PRESETS, PresetParameters, replayTrace } from './src'

const parameters = PresetParameters.make({ capacity: 8, windowDuration: 1_000, refillAmount: 4, maxKeyCount: 64 })
const time = scriptedClock()
const trace = [
  { at: 999, key: 'a', weight: 8 },
  { at: 1_000, key: 'a', weight: 8 },
  { at: 1_100, key: 'b', weight: 1 },
]

const summary = replayTrace(trace, CLIENT_DECIDER_PRESETS['fixed-window'](parameters, time.clock), time, parameters)
// summary.outcomes.allowed is 3, summary.clients is 2, summary.peakAdmittedWeight is 16
```

`PresetParameters.make` checks the four numbers once, so both the keyed-table presets and the hand-written baseline read
checked values; `knotkit/rate-limit` re-checks its own options record, because that package owns its bounds.
`replayTrace` moves the clock to each arrival, counts the five outcomes, and reports the trailing-window peak. The
`map-fixed-window` preset answers this example identically: where a client stays inside its window, the bounded table is
the hand-written counter plus bookkeeping.

From this directory, `bun run memory` replays the pinned trace once per preset and prints one line of JSON each:
retained bytes per client, the client count, the trailing-window peak, and how the arrivals were decided.

## Presets and the baseline

`src/injection.ts` declares the contract — one decision per arrival and the number of clients held — and imports no
factory. `src/injectables.ts` is the only module naming a knotkit structure, and its frozen table enrolls each preset:

| Preset                   | Structure                                                      | Documented weight per trailing window       |
| ------------------------ | -------------------------------------------------------------- | ------------------------------------------- |
| `fixed-window`           | `fixedWindowRateLimiter` behind `keyedRateLimitTable`          | 2 x `capacity`, across a boundary           |
| `sliding-window-log`     | `slidingWindowLogRateLimiter` behind `keyedRateLimitTable`     | exactly `capacity`                          |
| `sliding-window-counter` | `slidingWindowCounterRateLimiter` behind `keyedRateLimitTable` | approaching 2 x `capacity`, never above it  |
| `token-bucket`           | `tokenBucketRateLimiter` behind `keyedRateLimitTable`          | `capacity` plus one window's `refillAmount` |
| `map-fixed-window`       | the hand-written `Map` counter, no bound on keys               | 2 x `capacity`, across a boundary           |

The four held presets are built from `__RATE_LIMITER_LAYOUTS`, keyed by `RateLimiterKind`, over each kind's row of
`RateLimiterParametersByKind`, so a kind added to `RATE_LIMITER_KINDS` fails to typecheck in `CLIENT_DECIDER_PRESETS`
and in `trailingWindowBounds` until it is enrolled in both. `CLIENT_DECIDER_KINDS` derives the sweep order from the same
table, and the dataset test, the benchmark, and the memory measurement all iterate it instead of keeping their own
lists. [Contract](./src/injection.ts) · [Presets](./src/injectables.ts) · [Bounds](./src/bounds.ts)

Every table preset is built with `whenFull: 'refuse'` (`TABLE_FULL_CHOICE`), so a client the table has no room for is
turned away instead of admitted untracked. The other choice would hide the bound: an untracked allowance spends weight
no meter recorded, which no trailing-window bound can account for.

The baseline is the same algorithm as `fixed-window` with nothing around it: no weight validation, no clock clamp, no
freshness bookkeeping, and no key bound. Everything it leaves out is a decision a held meter pays for, and the benchmark
table prices that difference.

## Workload

[`fixtures/workloads.json`](./fixtures/workloads.json) records the parameters; the trace is generated from them and
replayed, never vendored arrival by arrival.

| Part            | Clients | Arrivals | What it exercises                                                     |
| --------------- | ------: | -------: | --------------------------------------------------------------------- |
| steady          |      48 |    2,407 | a client already in the table, at 80 ms to 240 ms between arrivals    |
| `burst`         |       1 |        6 | the whole capacity on each side of three successive window boundaries |
| `drip`          |       1 |    1,001 | the capacity on the last millisecond, then one unit per millisecond   |
| flood           |   4,096 |    4,096 | a brand-new key on every millisecond from 8,000 to 12,095             |
| **whole trace** |   4,146 |    7,510 | 3 ms to 12,095 ms, capacity 8, a 1,000 ms window, room for 64 clients |

Gaps for the steady clients are drawn per client from SplitMix32 seed `20261119`, so each client's cadence is fixed for
its whole run. The two boundary clients replay the `boundary-burst` and `end-of-previous-window` shapes of
`arrivalSchedules` on the trace's own millisecond scale. The flood is the one arrival per key that makes the key bound
visible. [Trace simulator](./__tests__/support/fixtures.ts)

The dataset test pins the generated trace's length and SHA-256, so a change to generation is a visible diff rather than
a quiet shift in every number below.

## Correctness

The trailing-window measurement is an independent two-pointer sweep over each client's admitted arrivals, sharing no
code with any preset: the window is `(end − windowDuration, end]`, the edge every kind documents, and the maximum over
every millisecond equals the maximum over the arrival instants. An `untracked` allowance counts as admitted weight,
because the server did let it through.

The dataset test holds every preset to its documented bound on the pinned trace, and the measured peaks sit at or below
them: `fixed-window` 16 of 16, `sliding-window-log` 8 of 8, `sliding-window-counter` 15 of 16, `token-bucket` 11 of 12,
`map-fixed-window` 16 of 16. It also replays the flood against the key bound: every keyed table stays at or below
`maxKeyCount` clients, while the baseline's client count ends at exactly the number of distinct keys in the trace,
4,146.

The unit suite compares the `map-fixed-window` preset and the keyed `fixed-window` preset against an independent oracle
— a `Map` of `fixedWindowRateLimiter` meters, one per key — over 200 seeded sequences of 60 arrivals each, including
weights above the capacity. Both must report the same outcome for every arrival and end with the same client count. A
second unit test pins the constructed parameters: each of the four numbers is rejected when it is not a positive safe
integer. [Conformance](./__tests__/dataset/conformance.test.ts) ·
[Unit suite](./__tests__/unit/per-client-rate-limit.test.ts)

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

From this directory, run `bun --bun run bench --reporter=json --outputFile=/tmp/per-client-rate-limit.json`. Each timed
sample builds one preset from a fresh state and decides all 7,510 arrivals, counting allowances into the benchmark sink;
the trace and the parameters are built outside the timed body. Each row uses 5 warmups and 20 measured runs. Times below
are milliseconds per replay and decisions per second, both taking the median p50 of five fresh Bun 1.4.4 processes on an
Apple M1 Pro; the relative margin of error was at most 4.7% in the bounded case and 13.1% in the room-filling one.
[Timed cases](./__tests__/bench/per-client-rate-limit.bench.ts)

Retained bytes come from `bun run memory`, in a process of its own, replaying the whole trace into 16 independent copies
and reading `heapUsed` after `Bun.gc(true)`. Six processes per preset agreed within 2%, and the `sliding-window-counter`
row accounted for all of that spread. A per-client figure carries its preset's fixed overhead divided over the clients
the row names. [Retained memory](./__tests__/bench/retained-memory.ts)

| Preset                   | ms per replay | Decisions/s | Bytes per client | Retained bytes | Most weight per window |
| ------------------------ | ------------: | ----------: | ---------------: | -------------: | ---------------------: |
| `fixed-window`           |         2.292 |   3,276,531 |              822 |         52,608 |                     16 |
| `sliding-window-log`     |         3.848 |   1,951,654 |            2,664 |        170,496 |                      8 |
| `sliding-window-counter` |         2.281 |   3,292,476 |              842 |         53,888 |                     15 |
| `token-bucket`           |         2.808 |   2,674,593 |              726 |         46,464 |                     11 |
| `map-fixed-window`       |         0.339 |  22,160,315 |              165 |        684,090 |                     16 |

The bounded table costs 7 to 11 times the hand-written counter per decision and stays inside 64 clients: about 46 KB to
170 KB retained against the baseline's 684 KB at 4,146 clients. The log is the slowest and heaviest of the four because
a denial walks its buffered instants to name an exact `retryAfter`, and its state is one entry per admitted unit of
weight. The token bucket is the lightest, at one arrival time in two integers, and it is also the strictest here: 11
units in a trailing window against the fixed window's 16.

The key bound is part of the cost, and refusing a client is cheaper than remembering one. With room for every one of the
4,146 clients the same trace takes 4.181 ms under `fixed-window`, 18.116 ms under `sliding-window-log`, 4.314 ms under
`sliding-window-counter`, and 4.418 ms under `token-bucket`, which is the second case in the timed file. The baseline
stays at 0.331 ms, because its own cost never depended on a bound.

These timings cover the limiter and nothing else: no request is served, and the baseline's decision path is shorter by
design, since it validates no weight, clamps no clock, and tracks no freshness. The comparison is what a server pays for
the bound, not a claim that the same work is done on both sides.

## Layout

`src/` holds the preset contract, the frozen preset table and its only knotkit imports, the hand-written baseline, the
replay and its trailing-window measurement, and the documented bound per preset. `fixtures/` records the trace
parameters. `__tests__/` holds the trace simulator, the fixture loader, the unit and dataset tests, the benchmark, and
the retained-memory measurement.

## License

[MIT](../../LICENSE).

# Notification replay

Can a webhook replay fit within a delivery cap before it builds any deliveries? Every archived event goes to every
subscription on its topic. On the pinned fixtures, moving one hot topic changes the replay from 1,012,000 to 12,000
deliveries while both input sizes and their global frequency summaries stay identical.

## Origin

[LpBound, §3.1, equations 11–14](https://arxiv.org/pdf/2502.05912#page=7) describes upper bounds for a two-way join
using input sizes, maximum frequencies, and ℓ₂ norms. This problem applies those inequalities to notification replay and
sums the bounds over shared ranges of topic IDs. Archive replay is a recovery workflow supported by systems such as
[Amazon EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-replay-archived-event.html).

## Usage

Run from the repository root after `bun install`.

```sh
bun --bun run --filter @knotkit/problem-notification-replay quality
```

Inside this problem, import from `./src/index.ts`.

```ts
import { planReplay, prepareReplaySource, replay } from './src/index.ts'

const scope = { snapshotId: 'may-20-replay', topicCount: 3, rangeCount: 3 }
const events = prepareReplaySource(scope, [0, 0, 1])
const subscriptions = prepareReplaySource(scope, [0, 2, 2])

const plan = planReplay(events.summary, subscriptions.summary, 2n)
console.log(plan.certified) // true

const result = replay(events, subscriptions, 2n)
console.log(Array.from(result.deliveries ?? []))
// [{ eventId: 0, subscriptionId: 0 }, { eventId: 1, subscriptionId: 0 }]
```

Each source publishes a summary of the rows selected for the replay. Use the same immutable snapshot identity, topic ID
mapping, and range count on both sides. The planner receives the summaries. An inconclusive result requests an exact
count from the sources. An allowed replay yields pairs lazily, using row positions as IDs. The cap applies to these
pairs before retries.

## Worked example

Every fixture has 11,000 events and 11,000 subscriptions across 10,000 topics. The cap is 100,000 deliveries. The
uniform estimate uses the total rows and assumes every topic has the same degree on each side.

| Topic frequencies              | Uniform estimate | Max-degree bound | Global ℓ₂ bound | 100-range bound | Exact deliveries |
| ------------------------------ | ---------------: | ---------------: | --------------: | --------------: | ---------------: |
| Same hot topic                 |           12,100 |       11,011,000 |       1,012,000 |       1,012,000 |        1,012,000 |
| Hot topics in different ranges |           12,100 |       11,011,000 |       1,012,000 |          12,000 |           12,000 |
| Hot topics in the same range   |           12,100 |       11,011,000 |       1,012,000 |       1,012,000 |           12,000 |
| Same moderately hot topic      |           12,100 |        1,661,000 |          43,202 |          42,824 |           42,800 |

The first three fixtures have one topic with 1,001 rows on each side and one row at every other topic. Where the hot
topics land decides whether the range summary can certify the replay. In the fourth fixture, the global ℓ₂ bound alone
certifies the cap while the maximum frequency still gives a bound above it.

## Counting layouts

[`knotkit/frequency-table`](../../packages/frequency-table) builds exact per-topic counts. The flat layout is the
default for this dense domain with point reads and updates. The Fenwick layout runs through the same fixtures and build
benchmark. [`knotkit/inverted-index`](../../packages/inverted-index) gives the replay worker subscription IDs for each
event topic.

## Correctness

The exact count is the sum of `events[topic] × subscriptions[topic]` across topics. Each source summarizes a range with
its row count, maximum frequency, and sum of squared frequencies. Multiplying one side's row count by the other side's
maximum bounds the range total in either direction. Cauchy–Schwarz gives a third bound, the square root of the product
of the two sums of squares. Since deliveries are integers, the square root can be rounded down. The planner takes the
smallest bound for each range and adds those bounds because matching topics always belong to the same range.

The dataset tests pin the fixture digest, verify the published counts and bounds for both layouts, and traverse the
allowed replays. A seeded property test compares the planner and exact counter against pairwise matching on small
inputs. Snapshot checks and frozen source rows keep the planner and replay worker on the same data.

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

```sh
bun --bun run --filter @knotkit/problem-notification-replay quality
bun --bun run --filter @knotkit/problem-notification-replay bench --reporter=verbose
```

The first command rotates topic IDs eight times per fixture with seed 2512. A rotation preserves the exact counts and
global summaries and can change which hot topics land in the same range.

| Ranges | Certified replays (of 32) | Summary bytes | Mean bytes including exact fallback |
| -----: | ------------------------: | ------------: | ----------------------------------: |
|      1 |                         8 |            32 |                              60,032 |
|     10 |                         8 |           320 |                              60,320 |
|    100 |                        16 |         3,200 |                              43,200 |
|  1,000 |                        16 |        32,000 |                              72,000 |

The byte counts model two fixed-width summary payloads with a 32-bit row count, 32-bit maximum, and 64-bit sum of
squares per range and source. The exact baseline assumes two dense 32-bit count vectors totaling 80,000 bytes. Headers
and transport are outside this model. The benchmark ran on an Apple M1 Pro with Bun 1.4.4 and Vitest 5.1.1. It times
source preparation, summary evaluation, the exact keyed count, and indexing plus streaming separately on the same seeded
fixture. Vitest instruments module access, which adds overhead to the frequency-table calls. The savings depend on how
often summaries are reused and how often the planner can certify the cap.

## Layout

- `src/profile.ts` builds an immutable source and its range summaries.
- `src/plan.ts` decides whether the summary is enough to certify a replay.
- `src/replay.ts` counts exactly on demand and streams pairs for an allowed replay.
- `fixtures/replays.json` describes the deterministic fixture inventory.

## License

[MIT](../../LICENSE)

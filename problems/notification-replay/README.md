# Notification replay

An operator wants to resend four webhook events and has room for eight deliveries. Three events are order updates and
one is a refund. Each event goes to every subscription on its topic. With three order subscriptions and one refund
subscription, the replay creates **10 deliveries** (`3 × 3 + 1 × 1`). Move two subscriptions from orders to refunds and
the same batch creates **6 deliveries** (`3 × 1 + 1 × 3`). This problem checks the delivery cap before creating any of
those pairs.

## Origin

Systems such as Amazon EventBridge replay archived events to recover from failures. This example uses synthetic event
and subscription data.
[Amazon EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-replay-archived-event.html)

The bounds come from a paper about matching rows on a shared key. Here, the key is the topic.
[LpBound, §3.1, equations 11–14](https://arxiv.org/pdf/2502.05912#page=7)

## Usage

Run the fixture report from the repository root after `bun install`.

```sh
bun --bun run --filter @knotkit/problem-notification-replay quality
```

### Terminal demo

```sh
bun run demo:problem:notification-replay
```

The four-event example above holds the cap at eight deliveries and changes which topic has the most subscriptions. The
global bound is ten in both cases. Separate topic summaries approve the six-delivery replay, and an exact count rejects
the ten-delivery replay.

![With most subscriptions on orders, every bound exceeds the cap of eight and the exact count of ten rejects the replay. With most on refunds, the topic bound of six approves it without counting.](./figures/delivery-cap.png)

## Why use a bound?

With both sets of counts by topic on hand, multiply the two counts for each topic and add the products. That's the exact
count. Building a summary also takes a pass over the topic counts.

A bound can save work when the planner already has both summaries and would have to fetch the detailed counts. If the
bound fits the cap, the planner can approve the replay from the summaries alone. If the bound exceeds the cap, the demo
computes the exact count in the same process and proceeds only if the count fits.

A summary of the whole input records how many rows there are and how concentrated they are. It loses which topic is
busiest. In the four-event example, both subscription lists have four rows, a largest count of three, and a sum of
squared counts of ten (`3² + 1²`). Those values are compatible with a 10-delivery replay, so they give the planner too
little information to approve either case at a cap of eight.

With two shared topic ranges, orders and refunds get separate summaries. For the six-delivery case, the planner can
bound orders at three deliveries and refunds at three. Adding those bounds gives six, so the replay can proceed from the
summaries alone.

### Try a range with more than one topic

Split four topics into two ranges, `[0, 1]` and `[2, 3]`. The first range has three events and zero subscriptions, so it
contributes zero deliveries. The second has one event, and its busiest topic has three subscriptions. That bounds the
replay at three deliveries, within a cap of five. When the replay runs, it finds one matching subscription on topic `3`.

Save this example as `example.ts` in this directory and run `bun --conditions=@knotkit/source example.ts`. Each array
entry represents one event or one subscription.

```ts
import { planReplay, prepareReplaySource, replay } from './src/index.ts'

const scope = { snapshotId: 'four-events', topicCount: 4, rangeCount: 2 }
const events = prepareReplaySource(scope, [0, 0, 0, 3])
const subscriptions = prepareReplaySource(scope, [2, 2, 2, 3])
const cap = 5n

const plan = planReplay(events.summary, subscriptions.summary, cap)
console.log(plan.l2Bound, plan.upperBound, plan.certified) // 10n 3n true

const result = replay(events, subscriptions, cap)
console.log(Array.from(result.deliveries ?? []).length) // 1
```

## The same effect at 10,000 topics

Every fixture has 11,000 events and 11,000 subscriptions. The cap is 100,000 deliveries. In the first three cases, each
input has one hot topic with 1,001 rows and one row at each other topic. The uniform estimate of 12,100 assumes an even
spread across topics. Using that estimate to check the cap would approve the 1,012,000-delivery replay.

| Topic frequencies              | Uniform estimate | Max-degree bound | Global ℓ₂ bound | 100-range bound | Exact deliveries |
| ------------------------------ | ---------------: | ---------------: | --------------: | --------------: | ---------------: |
| Same hot topic                 |           12,100 |       11,011,000 |       1,012,000 |       1,012,000 |        1,012,000 |
| Hot topics in different ranges |           12,100 |       11,011,000 |       1,012,000 |          12,000 |           12,000 |
| Hot topics in the same range   |           12,100 |       11,011,000 |       1,012,000 |       1,012,000 |           12,000 |
| Same moderately hot topic      |           12,100 |        1,661,000 |          43,202 |          42,824 |           42,800 |

The second and third replays both fit. The planner can approve the second from its range summaries. For the third, the
two hot topics share a range, so the planner falls back to an exact count. In the fourth case, the global ℓ₂ bound alone
is enough to approve the replay.

## Counting layouts

Knotkit's frequency table counts rows by topic. Those counts supply the summaries and the exact fallback. The flat
layout is the default for dense topic IDs. The fixture tests and profile-building benchmark also run with the Fenwick
layout. [Frequency table](../../packages/frequency-table)

When an approved replay starts streaming, it indexes the subscription rows by topic. For each event, the index looks up
the IDs of subscriptions on that topic. [Inverted index](../../packages/inverted-index)

## Correctness

For each shared range, both sources report the row count, largest count for any topic, and sum of squared topic counts.
Multiplying one side's row count by the other side's largest topic count gives an upper bound. Swapping the sides gives
another. Cauchy–Schwarz gives the ℓ₂ bound. Multiply the two sums of squares and take the integer square root, rounding
down because the exact total is an integer. The planner takes the smallest of the three bounds per range and adds them.
A matching pair always belongs to one range because both sides use the same topic IDs and boundaries.

Use the same snapshot identity, topic ID mapping, and number of ranges on both sides. Source preparation copies the rows
so the counts and the delivery iterator read the same data. The iterator yields event and subscription row IDs. The cap
applies to those pairs before retries.

The dataset tests pin the fixtures, check the bounds and exact counts with both layouts, and walk the approved
deliveries. A seeded property test compares the planner and exact counter against pairwise matching on small inputs.

## Benchmarks

These figures are historical. Re-run the benchmark on the target hardware before using them for a runtime decision.

```sh
bun --bun run --filter @knotkit/problem-notification-replay quality
bun --bun run --filter @knotkit/problem-notification-replay bench --reporter=verbose
```

The fixture report rotates topic IDs eight times per fixture with seed 2512. Rotating the IDs preserves the exact counts
and global summaries. It can move hot topics into or out of the same range.

| Ranges | Replays approved from summaries (of 32) | Bytes for both summaries | Mean bytes including exact fallback |
| -----: | --------------------------------------: | -----------------------: | ----------------------------------: |
|      1 |                                       8 |                       32 |                              60,032 |
|     10 |                                       8 |                      320 |                              60,320 |
|    100 |                                      16 |                    3,200 |                              43,200 |
|  1,000 |                                      16 |                   32,000 |                              72,000 |

The table models a separate planner that fetches both count arrays when it needs the exact count. Each summary stores
two 32-bit counts and a 64-bit sum of squares in 16 bytes per range. Fetching both arrays costs 80,000 bytes. With 100
ranges, each trial reads 3,200 summary bytes. Half the trials also fetch the arrays, giving a mean of 43,200 bytes.

If one source can receive the other source's count array and compute the exact total there, the payload is about 40,000
bytes plus the result. That costs less than the 100-range average on this workload. A service that already holds both
arrays can return the exact total as one number. All of these comparisons count payload bytes and exclude headers and
transport.

The timing benchmark runs in one process. It separates source preparation, summary evaluation, the exact count, and
indexing plus streaming. The local run used an Apple M1 Pro with Bun 1.4.4 and Vitest 5.1.1. Vitest instruments module
access, which adds overhead to the frequency-table calls.

## Layout

- `src/profile.ts` builds the source counts and summaries.
- `src/plan.ts` checks whether the summaries put the replay within the cap.
- `src/replay.ts` falls back to an exact count and streams approved pairs.
- `fixtures/replays.json` defines the deterministic replays.

## License

[MIT](../../LICENSE)

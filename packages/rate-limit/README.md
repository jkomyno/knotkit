# `knotkit/rate-limit`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://img.shields.io/bundlejs/badge/knotkit/rate-limit?style=flat-square)](https://bundlejs.com/?q=knotkit%2Frate-limit)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/rate-limit/)

`knotkit/rate-limit` answers one question per request: may this request spend its weight now, and if not, how long until
it may. Four algorithms share one `RateMeter` contract — fixed window, sliding-window log, sliding-window counter, and
token bucket — and each states the most weight it can admit in a trailing window, so the choice between them is made by
the promise the server owes its clients rather than by name. A `keyedRateLimitTable` holds one meter per client under a
bound on how many clients it tracks, and takes any object that meets the meter contract, which is how a caller supplies
an algorithm the four do not cover.

Every quantity is an exact integer: weights, capacity, window duration, and refill amounts are positive safe integers,
clock readings are rounded down to whole milliseconds, and a construction whose largest product would stop being exact
is rejected. That is what lets `retryAfter` be the _least_ whole millisecond a request must wait rather than an
approximation of it.

## Install

```bash
npm install knotkit
```

`knotkit/rate-limit` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun. It builds on `knotkit/cache`
for the `Clock` type and `knotkit/heap` for the keyed table's ordering, which ship in the same package, and on nothing
else.

## Use

```ts
import { fixedWindowRateLimiter } from 'knotkit/rate-limit'

const meter = fixedWindowRateLimiter({
  capacity: 2,
  windowDuration: 1_000,
  clock: () => 582,
})

meter.take(1) // { outcome: 'allowed' }
meter.take(1) // { outcome: 'allowed' }
meter.take(1) // { outcome: 'denied', retryAfter: 418 }
```

A decision is one of three shapes, and the third one is not a denial:

- `{ outcome: 'allowed' }` — the weight was spent.
- `{ outcome: 'denied', retryAfter }` — nothing was spent, and a request of the same weight succeeds after exactly
  `retryAfter` milliseconds with no other traffic. It is never below `1`.
- `{ outcome: 'never-fits' }` — the weight is above the meter's capacity, so no wait changes the answer. There is no
  `retryAfter`, because none exists.

`peek(weight)` returns the decision `take(weight)` would and spends nothing, so a server can ask before it acts. Nothing
in the package reads the time on its own: every meter reads the `clock` it was given.

Limit many clients with one table, which builds a meter per client on demand and forgets a client only once its meter is
fresh again:

```ts
import { keyedRateLimitTable, tokenBucketRateLimiter } from 'knotkit/rate-limit'

const limits = keyedRateLimitTable<string>({
  maxKeyCount: 100_000,
  whenFull: 'refuse',
  clock: () => Date.now(),
  meter: (clock) => tokenBucketRateLimiter({ capacity: 20, windowDuration: 1_000, refillAmount: 10, clock }),
})

limits.take('client-7', 1) // { outcome: 'allowed', untracked: false }
```

A table decision adds two shapes to the meter's three: `{ outcome: 'allowed', untracked: true }` when the table had no
room for a new client and the caller chose `allow-untracked`, and `{ outcome: 'refused' }` when it chose `refuse`. The
table never guesses between them: `whenFull` is required, because refusing locks legitimate clients out during a flood
and admitting lets the flood through, and only the server knows which loss it can absorb.

### Demo

See what each kind admits when the same arrivals hit all four.

Run `bun run demo:rate-limit` from the repository root to change the capacity, or to pick another arrival schedule.

![On the boundary-burst schedule at a capacity of 8, the fixed window holds 16 weight units in one trailing window while the other three hold 8, and a denial reports a 999 ms wait for the log against 1000 ms for the fixed window.](./figures/admission-bounds.png)

One row per kind. The left panel is the most weight that kind was admitted in a single trailing window, so the log's row
is the capacity itself and the fixed window's is twice it. The right panel shows the wait a denial reports, in
milliseconds. For an HTTP `Retry-After` delay, use `String(Math.ceil(decision.retryAfter / 1000))` after narrowing the
decision to `denied`. A 999 ms wait produces the header value `"1"`.
[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3)

The property suite replays the same arrival schedule. [Choose an implementation](#choose-an-implementation)

## Choose an implementation

Each kind keeps a different promise about the most weight it admits in one trailing window
`(now − windowDuration, now]`. Choose the weakest promise the server can keep, because each step down that list costs
less memory or less time.

| Kind                     | Most weight in one trailing window                                                                                             | State per client                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| `sliding-window-log`     | exactly `capacity`                                                                                                             | up to `capacity` instants and weights  |
| `sliding-window-counter` | `capacity` when the previous window was evenly spread, up to `capacity` plus its decayed remainder, approaching 2 x `capacity` | one window index and two counters      |
| `token-bucket`           | `capacity` plus whatever refills during the window, and never more than `capacity` at one instant                              | one arrival time, held as two integers |
| `fixed-window`           | 2 x `capacity` across a boundary, `capacity` within any one window of the grid                                                 | one window index and one counter       |

The sliding-window counter's worst case is reached by a caller that spends the whole capacity in the last millisecond of
one window and then one unit per millisecond after it: 19 units against a capacity of 10. The fixed window's is reached
by a burst at each side of a boundary. Both are replayed by the shared arrival corpus in `knotkit/testing` and pinned in
`__tests__/unit/bounds.props.test.ts`, which also proves the log never exceeds the capacity and the token bucket never
exceeds capacity plus its refill.

`RATE_LIMITER_KINDS` lists every built-in `kind`, and `__RATE_LIMITER_LAYOUTS` maps each kind to its factory, so a sweep
covers a kind added later without an edit. Each kind's options record is its row of `RateLimiterParametersByKind`.

## API

`fixedWindowRateLimiter(options)`, `slidingWindowLogRateLimiter(options)`, and
`slidingWindowCounterRateLimiter(options)` take `{ capacity, windowDuration, clock }`. `tokenBucketRateLimiter(options)`
adds `refillAmount`.

`capacity` is the most weight one instant can admit from a fresh state, the same meaning in every kind: a weight above
it is `never-fits` everywhere. `windowDuration` is the width of the kind's trailing window in the milliseconds of
`clock`. `refillAmount` is the weight a token bucket regains over one `windowDuration`.

Every meter exposes:

- `kind` — one of `RATE_LIMITER_KINDS`, or `'custom'` for a meter you built.
- `capacity` — the bound a single request cannot exceed.
- `take(weight)` and `peek(weight)` — one decision each, differing only in whether the weight is spent.
- `freshAt()` — the instant its state equals a fresh meter's, in whole milliseconds of the clock.

`keyedRateLimitTable<K>({ maxKeyCount, meter, clock, whenFull })` returns a table with `size`, `maxKeyCount`,
`take(key, weight)`, and `peek(key, weight)`. A `peek` for a key the table does not hold answers with what that key's
own fresh meter would decide and adds no key. A weight that can never fit is answered before the table considers its own
key bound, so a table too full to track a client still reports the request as impossible rather than admitting it
untracked.

## Two limits per client

A meter is any object with `kind`, `capacity`, `take`, `peek`, and `freshAt`, so two quotas for one client are one meter
that peeks both, spends both only when both allow, and reports the longer wait:

```ts
import { fixedWindowRateLimiter, keyedRateLimitTable, type RateLimitDecision, type RateMeter } from 'knotkit/rate-limit'

function requestsAndTokens(clock: () => number): RateMeter {
  const requests = fixedWindowRateLimiter({ capacity: 100, windowDuration: 60_000, clock })
  const tokens = fixedWindowRateLimiter({ capacity: 10_000, windowDuration: 60_000, clock })

  const decide = (weight: number, spend: boolean): RateLimitDecision => {
    if (requests.peek(weight).outcome === 'never-fits' || tokens.peek(weight).outcome === 'never-fits') {
      return { outcome: 'never-fits' }
    }

    const denials = [requests.peek(weight), tokens.peek(weight)].filter((decision) => decision.outcome === 'denied')
    const longest = Math.max(0, ...denials.map((decision) => (decision.outcome === 'denied' ? decision.retryAfter : 0)))

    if (denials.length > 0) {
      return { outcome: 'denied', retryAfter: longest }
    }

    if (spend) {
      requests.take(weight)
      tokens.take(weight)
    }

    return { outcome: 'allowed' }
  }

  return {
    kind: 'custom',
    capacity: Math.min(100, 10_000),
    take: (weight) => decide(weight, true),
    peek: (weight) => decide(weight, false),
    freshAt: () => Math.max(requests.freshAt(), tokens.freshAt()),
  }
}
```

The table reads that meter's `freshAt` and trusts it. It cannot verify the report without running your algorithm again,
so a meter that reports fresh while it is still in debt makes the table forget a key that was not done, which forgives
its clients. Report the instant your meter's state really does equal a fresh one's, and never an instant earlier than
one a previous call reported: the table keeps a key's first report as a lower bound.

## Errors

Every failure is a `RateLimitInvalidInputError` with a `code`:

| Code                      | Cause                                                                 |
| ------------------------- | --------------------------------------------------------------------- |
| `INVALID_CAPACITY`        | `capacity` is not a positive safe integer                             |
| `INVALID_WINDOW_DURATION` | `windowDuration` is not a positive safe integer                       |
| `INVALID_REFILL_AMOUNT`   | `refillAmount` is not a positive safe integer                         |
| `INVALID_WEIGHT`          | a request's `weight` is not a positive safe integer                   |
| `INVALID_MAX_KEY_COUNT`   | `maxKeyCount` is not a positive safe integer                          |
| `INVALID_WHEN_FULL`       | `whenFull` is neither `refuse` nor `allow-untracked`                  |
| `INVALID_CLOCK_READING`   | the injected clock returned a number that is not finite               |
| `PARAMETERS_TOO_LARGE`    | `capacity x windowDuration` is too large for exact integer arithmetic |

An oversize request is not an error: a weight above `capacity` is the `never-fits` decision, because it is a fact about
the request rather than a caller bug, and a limiter already returns a decision.

## Performance

Run the suite from `packages/rate-limit` with
`bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`. It times each kind taking 100,000
cycling weights on one meter over a rising clock, and a keyed `fixed-window` table over 100 clients against a naive
`Map` of counters.

Measured figures are historical; re-run the suite on the target hardware before using them for a runtime decision. The
per-kind cost of a realistic per-client workload, with retained memory and the most weight each kind admitted in a
trailing window, is the
[Benchmarks table of the per-client rate limit problem](../../problems/per-client-rate-limit/README.md#benchmarks).

## How it works

**The clamp.** Every meter wraps its clock in one reading that rounds down to whole milliseconds and never goes below
the highest value it has already seen. A server passes `Date.now()`, which can step backwards, and a regressed reading
would otherwise rewind a window or move a bucket's arrival time back, forgiving the client exactly when the server is
least able to afford it. A keyed table clamps once and builds every meter with that one reading, so a meter it forgot
and rebuilt sees the time the one it replaced would have seen. The same clamp holds a large forward jump: after the
clock reads far ahead, a later real reading behind it cannot roll a window or refill a bucket, so every meter it feeds
stays frozen at the jumped reading until the clock passes it again.

**Fixed window.** Windows sit on one grid anchored at clock zero, `windowIndex = floor(now / windowDuration)`, so every
client's allowance resets at the same instant. The state is that index and the weight spent in it.

**Sliding-window log.** The window is `(now − windowDuration, now]`, which is why a request taken exactly one window
behind `now` has already left it. The meter keeps the instant and weight of everything still inside, prunes what has
left, and answers a denial with the instant enough old weight expires. Because every weight is a positive integer and
the kept weights sum to `capacity` at most, it holds at most `capacity` entries.

**Sliding-window counter.** Two counters and the current window index. A request fits when
`previous × (windowDuration − elapsed) + (current + weight) × windowDuration` is within `capacity × windowDuration`,
which treats the previous window as if its weight had been spread evenly over it and only the part still inside the
trailing window mattered.

**Token bucket.** A two-number token bucket carries a fractional token count, and one unit of weight refills over
`windowDuration / refillAmount` milliseconds, which is rarely a whole number. This kind carries the same state as one
arrival time instead, `arrival = arrivalMs + arrivalStep / refillAmount`, so the interval is never formed and absolute
time is never multiplied by the refill amount — which at `Date.now()` scale would lose whole milliseconds. Multiplying
the admission comparison by `refillAmount` clears its only fraction, and the result is the same decision and the same
`retryAfter` a continuously refilled two-number bucket makes under a monotonic clock, which
`__tests__/unit/token-bucket.test.ts` asserts against an independent model.

**The keyed table.** It orders its keys by the instant each becomes fresh, in a `knotkit/heap` priority queue. A meter's
fresh instant never decreases, so the instant read when a key was created stays a lower bound, and a take leaves the
queue alone. When a new key arrives with no room, the table asks each key whose queued instant has passed for its
current one, forgets the first that is fresh, and queues the others at their corrected instants; if none is fresh, the
caller's `whenFull` choice answers.

## References

- The token bucket and the generic cell rate algorithm are the same rate limiter: ITU-T Recommendation I.371 describes
  the virtual scheduling algorithm, and Brandur Leach's "Rate Limiting, Cells, and GCRA" is the practical write-up this
  encoding follows.
- The sliding-window counter's estimate, and the worst case it inherits, are the two-window approximation used by
  Cloudflare's "Counting things" and by most per-minute API quotas.

## License

MIT. See [../LICENSE](../LICENSE).

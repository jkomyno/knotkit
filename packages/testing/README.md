# `knotkit/testing`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/testing&style=flat-square)](https://bundlejs.com/?q=knotkit%2Ftesting)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)

`knotkit/testing` provides the handful of helpers that every property suite in this tree reimplemented: a layout sweep
derived from a package's own `*_KINDS` and `__*_LAYOUTS` tables, a captured-error probe that keeps assertions
unconditional, a JSON round trip that names its own failure, a scripted random source that counts its draws, a scripted
clock a suite drives one reading at a time, the arrival corpus a time-based suite replays, and the optimiser barrier a
benchmark body writes into.

Use it in a repository that consumes `knotkit`, or in your own package that follows the same contract. It imports
neither Vitest nor fast-check: the helpers return values, and the runner is yours.

## Install

```bash
npm install --save-dev knotkit
```

`knotkit/testing` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun. It builds on `knotkit/errors` and
`knotkit/wire`, which ship in the same package, and on nothing else.

## Use

A layout sweep is the highest-leverage line in a Knotkit-style test suite. Derive it from the tables the package already
exports, and every layout is enrolled in every suite at once:

```ts
import { layoutRows } from 'knotkit/testing'
import { SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS, type SegmentedTrieFactory } from 'knotkit/trie'
import { describe, it } from 'bun:test'

const L = layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS)

describe.each(L)('%s', (kind, create: SegmentedTrieFactory) => {
  it('resolves the longest stored prefix', () => {
    // one body, run once per layout, named by the `kind` it reports
  })
})
```

The rest of this section is the suite shape the helpers exist for. `bun test` and `fast-check` are what this tree tests
with; nothing here depends on either.

```ts continue
import { scriptedRandomSource } from 'knotkit/testing'
import { weightedChoice } from 'knotkit/sampling'
import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'

describe('weightedChoice', () => {
  it('draws proportionally to weight', () => {
    const scripted = scriptedRandomSource([0x8000_0000])

    expect(weightedChoice(scripted.source, [1, 1])).toBe(1)
    expect(scripted.drawsConsumed()).toBe(1)
  })

  it('always returns a resident item', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 1_000 }), { minLength: 1 }), (weights) => {
        const scripted = scriptedRandomSource([0])
        const index = weightedChoice(scripted.source, weights)

        return index >= 0 && index < weights.length
      }),
      { numRuns: 100 },
    )
  })
})
```

A time-based package reads a clock it is handed instead of calling `Date.now()`, so the test owns the reading. Move it
to the millisecond before a boundary, assert, and move it across:

```ts continue
import { scriptedClock } from 'knotkit/testing'
import { createMeter } from './meter'

const time = scriptedClock()
const meter = createMeter({ clock: time.clock, capacity: 2, windowDuration: 1_000 })

meter.take(2) // allowed

time.advance(999)
meter.take(1) // denied, retryAfter 1

time.advance(1)
meter.take(1) // allowed: the weight spent in the first window has left it
```

A window boundary is where a time-based structure is wrong if it is wrong at all, so the traffic a suite drives it with
should not be invented per test. `arrivalSchedules` builds the four shapes every such suite needs from one window,
including the two that spend the whole capacity on the millisecond the boundary falls:

```ts
import { arrivalSchedules, scriptedRandomSource } from 'knotkit/testing'

const schedules = arrivalSchedules({
  source: scriptedRandomSource([0x8000_0000]).source,
  capacity: 4,
  windowDuration: 1_000,
  count: 3,
})

schedules.smooth.length // 3
schedules['boundary-burst'] // [{ at: 999, weight: 4 }, { at: 1_000, weight: 4 }]
schedules['end-of-previous-window'][0] // { at: 999, weight: 4 }
```

### Demo

Compare accepted faces and draw counts to catch a broken rejection path.

Run from a repository checkout.

```sh
bun run demo:testing
```

![Source draws consumed by one die roll rise from 1 to 5 as zero to four rejected draws are scripted before the same accepted draw, and every roll lands on face 2.](./figures/scripted-rejection.png)

Script both sides of the integer sampler's rejection path and assert the output and the separate draw count. Each
scripted rejection costs exactly one more draw, and the result is face 2 in every case.

## API

| Export                        | Purpose                                                       |
| ----------------------------- | ------------------------------------------------------------- |
| `layoutRows(kinds, layouts)`  | Derive `[kind, factory]` rows from a package's own tables     |
| `captureError(probe)`         | Run a probe and return what it threw                          |
| `replaceGlobal(name, value)`  | Replace one global and return the function that restores it   |
| `throughJson(projection)`     | Round-trip a projection through `JSON.stringify`/`JSON.parse` |
| `scriptedRandomSource(draws)` | Drive a sampler from an exact list of unsigned 32-bit draws   |
| `scriptedClock(reading?)`     | Drive a clock one reading at a time, backwards steps included |
| `arrivalSchedules(options)`   | Build the four arrival corpora over one window                |
| `benchmarkSink()`             | Allocate the one-element slot a timed body writes into        |
| `benchmarkTest(test)`         | Turn a runner's `test` into a benchmark registrar             |
| `sha256Hex(value)`            | Hash a string's UTF-8 bytes or a byte array to lowercase hex  |
| `editArtifact(bytes, edits)`  | Change a binary artifact's header or sections, reframed valid |
| `wireConformanceRows(input)`  | One `[code, probe]` row per wire failure reason for a decoder |

`layoutRows` returns an array in the order the `*_KINDS` array declares, paired with the factory the `__*_LAYOUTS` table
keys to each value. The type system requires the two arguments to agree; from untyped JavaScript a table missing an
entry produces an `undefined` factory, which this helper does not validate — a harness that throws would trade a clear
failure in the sweep for a failure in the harness.

`captureError` discards the probe's return value. It exists because an assertion on a thrown error's shape cannot run
inside the `catch` that caught it: a test runner sees that as a conditional assertion and its lint rules reject it.
Capture first, assert after.

`replaceGlobal` stands in for `vi.stubGlobal`, which `bun:test` does not ship. It redefines `globalThis[name]` and
returns a restore function that puts the original descriptor back, or deletes a global that did not exist. Call it in
the test and run the restore in `afterEach` or `finally`, so a runtime without a capability, such as
`SharedArrayBuffer`, can be simulated without leaking into the next test.

`throughJson` types its result as the caller's projection type rather than widening to `unknown`; the assertions that
follow are the check. It reports the coercions a text round trip really performs — `-0` becomes `0`, `undefined` object
fields vanish, `undefined` array slots become `null`, and a `Uint8Array` becomes an object with numeric keys.

`benchmarkTest` takes the runner's `test`, such as `test` from `bun:test`, and returns `benchmark(title, body)`. The
body receives `bench`, which creates a task from a name, optional untimed `beforeEach` and `afterEach` hooks, and a
body, and `meta`, a record every comparison in the benchmark reports. `bench.compare(...tasks, options)` samples the
tasks one after another, and `task.run(options)` samples one alone. Each phase, warmup then measurement, runs until both
its iteration count and its time in milliseconds are met; the defaults are 10 iterations over 500 ms after 5 warmup
iterations over 100 ms. A sample times one call with `performance.now()`, awaiting the result only when it is a promise.
Every comparison prints a table and one line, `knotkit-benchmark` followed by JSON with the title, options, `meta`, and
each task's p50, mean, minimum, maximum, and sample count; `KNOTKIT_BENCH_SAMPLES=1` adds the raw samples. The
collectors under `scripts/benchmarks` read that line.

`sha256Hex` pins fixture bytes and generated inputs. It uses Web Crypto rather than `node:crypto`, so it resolves to a
promise in every runtime.

`scriptedRandomSource` yields `draw / 2^32` per draw, the fraction shape `knotkit/prng` produces and `knotkit/sampling`
consumes, and counts every call. Past the end of the script it yields `0` rather than failing, so an implementation that
over-consumes keeps running and the `drawsConsumed()` assertion reports the overrun.

`scriptedClock` returns three arrow properties over one number: `clock` reads it, `advance` adds a signed count of
milliseconds to it, and `set` replaces it. `clock` is the same `() => number` a package takes as its `Clock` option, so
the test controls every reading the package sees. Readings are whole milliseconds on the script's own scale — only
differences between them matter — and `set` may go below the current reading, because a wall clock can move backwards
and an assumption that only a real clock exercises is the one that breaks in production.

`arrivalSchedules` returns a record with one ascending list per shape (`smooth`, `poisson`, `boundary-burst`,
`end-of-previous-window`), every instant a whole millisecond and every weight a positive integer no larger than
`capacity`. `smooth` places arrival `i` at `Math.floor((i * windowDuration) / count)`, one per equal slice of the width;
`poisson` draws `count - 1` exponential gaps of mean `windowDuration / capacity`, floored and held at one millisecond,
with the first arrival at `0`. Only `poisson` reads `source`. The two fixed shapes ignore it: both spend `capacity` on
the millisecond before the boundary, `boundary-burst` spends it again on the boundary itself, and
`end-of-previous-window` spends one unit on every millisecond after.

`editArtifact` and `wireConformanceRows` are for a module that persists through `knotkit/wire`. A decoder's negative
tests need bytes that are wrong in exactly one way. `editArtifact` changes a header field through a `DataView`, or a
section by tag, and frames the result as a valid envelope, so the test fails for the reason it names:

```ts
import { captureError, editArtifact, wireConformanceRows } from 'knotkit/testing'

const overBudget = editArtifact(sample, { header: (header) => header.setUint32(4, 1_000_001, true) })
const shortRun = editArtifact(sample, { sections: { 2: (labels) => labels.subarray(0, -1) } })

const rows = wireConformanceRows({
  sample,
  deserialize: (value) => deserializeDisjointSet(value, { codec }),
  probes: {
    'invalid-codec-result': () => deserializeDisjointSet(sample, { codec: failingCodec }),
    'decode-budget-exceeded': () => deserializeDisjointSet(overBudget, { codec }),
    'unknown-kind': () =>
      deserializeDisjointSet(editArtifact(sample, { header: (header) => header.setUint8(0, 0xee) }), { codec }),
  },
})

it.each(rows)('raises %s as a knotkit/disjoint-set parse error', (code, probe) => {
  expect(captureError(probe)).toMatchObject({ _tag: 'ParseError', moduleName: 'knotkit/disjoint-set', code })
})
```

`wireConformanceRows` provokes every failure the envelope owns from the sample alone, and takes one probe for each
failure that needs the module's own header or codec. That record is total: a reason added to `knotkit/wire` fails to
typecheck in every suite until the module says how its decoder raises it, or writes `'unreachable'`.

## Errors

One class from [`knotkit/errors`](https://www.npmjs.com/package/knotkit): `TestingInvalidInputError` for a harness call
that cannot be measured. Each instance carries `moduleName: 'knotkit/testing'`, `_tag: 'InvalidInputError'`, and a
`code` from `TESTING_ERROR_CODES`.

| Code                      | Thrown when                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `NOT_THROWN`              | `captureError` was given a probe that returned instead of throwing                                                                          |
| `NOT_JSON`                | `throughJson` was given a value `JSON.stringify` rejects, such as a circular object                                                         |
| `INVALID_ARTIFACT`        | `editArtifact` or `wireConformanceRows` was given bytes that are not a valid envelope, or an edit for a section the artifact does not carry |
| `NON_CONFIGURABLE_GLOBAL` | `replaceGlobal` was given a global it cannot redefine, such as `undefined`                                                                  |

All are harness mistakes, so they fail as such instead of surfacing a platform `TypeError` that reads like a defect in
the code under test. `layoutRows`, `scriptedRandomSource`, `scriptedClock`, `arrivalSchedules`, `benchmarkSink`, and
`sha256Hex` never throw.

## Performance

The helpers are test scaffolding, so their cost matters only against the number of assertions a suite runs. These
timings compare each helper with the inline code it replaces.

Measured on an Apple M1 Pro, macOS 14.4.1, arm64, Node.js 26.13.1. Vitest's `--repeats 3` records four runs of each
task; each value is the median of their four p50 latencies, running `__tests__/bench/testing.bench.ts`. Times are
milliseconds per workload invocation; the batch size is in the workload name.

| Workload        | Task                                   |   Batch | p50 ms |
| --------------- | -------------------------------------- | ------: | -----: |
| JSON round trip | `throughJson`                          |  20,000 | 16.255 |
| JSON round trip | inline `JSON.parse(JSON.stringify(…))` |  20,000 | 15.113 |
| Error capture   | `captureError`                         | 100,000 | 25.157 |
| Error capture   | inline `try`/`catch`                   | 100,000 |  7.630 |
| Scripted draw   | `scriptedRandomSource().source()`      | 100,000 |  0.428 |
| Scripted draw   | raw closure over one array             | 100,000 |  0.107 |

Two readings follow. `throughJson` costs about 8% more than the inline expression, which is the price of a named
`NOT_JSON` failure instead of a platform `TypeError`; at a handful of round trips per test that is nanoseconds.
`captureError` costs about three times an inline `try`/`catch` — 25 ms against 7.6 ms per 100,000 captures, or roughly
250 ns against 76 ns each — because each call allocates the probe closure. That is a per-assertion cost, not a per-draw
one, and the helper is not meant for hot loops.

Run it from `packages/testing`:

```bash
bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/testing.bench.ts
```

Each `bench.compare` prints a table and a `knotkit-benchmark` JSON line; set `KNOTKIT_BENCH_SAMPLES=1` to include the
raw samples. Re-measure on your deployment hardware and keep generated reports local.

## How it works

Every helper is a factory returning plain values, so a suite can pass them around, serialize them into a fixture, or
assert on them without a runner's globals.

`layoutRows` maps over the `*_KINDS` array and indexes the `__*_LAYOUTS` record. It does not inspect the factories,
dispatch on `kind`, or call anything: the pairing is the whole contract, and the type parameter carries it.

`captureError` wraps the probe in `try`/`catch` and returns the caught value untouched, including a thrown non-`Error`.
`throughJson` wraps the two platform calls and converts their single failure mode into `NOT_JSON`.
`scriptedRandomSource` holds the draw list and an index in its closure and returns two arrow properties over that state,
so reading `drawsConsumed()` cannot perturb the script. `scriptedClock` holds one number in its closure and returns
three arrows over it, so a reading is a plain variable read and a test can advance it as often as it likes.
`arrivalSchedules` builds the four lists eagerly and draws the exponential gaps in order, so a scripted source makes
them exact. `benchmarkSink` allocates one `Float64Array` per call, which is enough for the store to be observable while
staying out of the measured body's allocations.

## References

- The verification plane in [`contributing/design/vocabulary.md`](../../contributing/design/vocabulary.md) names the
  test grammar these helpers support: `describe` takes the export verbatim, `it` states the behavior, and a layout sweep
  is what keeps a closed enumeration honest.
- [`bun test`](https://bun.com/docs/test) provides `describe.each` and the `--rerun-each` repeats these benchmarks use;
  `benchmarkTest` adapts its `test` into the `bench` registrar.
- [`fast-check`](https://fast-check.dev/) provides the properties the sweeps run.

## License

`knotkit/testing` is available under the [MIT License](../LICENSE).

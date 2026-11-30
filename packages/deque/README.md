# `knotkit/deque`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/deque&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fdeque)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/deque/)

`knotkit/deque` is a double-ended queue: push, pop, and peek at either end in O(1), and read any position from either
end in O(1). It replaces the `Array` queue whose `shift` moves every remaining element, which turns a breadth-first walk
or a work list quadratic. Two layouts share one `Deque<A>` contract: `arrayDeque` for any element type and
`float64ArrayDeque` for numbers stored eight bytes apiece. Give either one a `capacity` and it becomes a sliding window:
a push onto a full deque evicts the element at the opposite end and hands it back.

## Install

```bash
npm install knotkit
```

`knotkit/deque` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

A first-in first-out queue pushes at the back and pops at the front:

```ts
import { arrayDeque } from 'knotkit/deque'

const frontier = arrayDeque({ items: ['parse', 'layout'] })
frontier.pushBack('render')
frontier.popFront() // 'parse'
frontier.popFront() // 'layout'
frontier.popFront() // 'render'
```

A bounded deque keeps the last `capacity` elements and returns the one a push evicts, so a running statistic subtracts
exactly what left the window:

```ts
import { float64ArrayDeque } from 'knotkit/deque'

const window = float64ArrayDeque({ capacity: 60 })
let sum = 0

function observe(value: number): number {
  sum += value
  const evicted = window.pushBack(value) // undefined until the window is full
  if (evicted !== undefined) sum -= evicted
  return sum / window.size
}
```

`pushFront` on a full deque evicts from the back instead. A deque without a `capacity` grows without bound and every
push returns `undefined`. `undefined` is never a storable value, so a push returning `undefined` always means nothing
was evicted. The type parameter excludes it too: `arrayDeque<number | undefined>()` does not compile. For a stream where
a value can be missing, store `null` and map it back on the way out:

```ts continue
const readings = arrayDeque<number | null>({ capacity: 5 })
for (const reading of stream) readings.pushBack(reading ?? null) // reading: number | undefined
const last = [...readings].map((value) => value ?? undefined)
```

`popBack`, `popFront`, `peekBack`, and `peekFront` throw `EMPTY` on an empty deque, and `at` throws `INVALID_INDEX` for
a position that does not exist, where an `Array` would return `undefined`. Check `size` first:

```ts continue
const second = recent.size >= 2 ? recent.at(-2) : undefined
```

Read by position with `at`, from the front with `0..size-1` and from the back with `-size..-1`, and walk front to back
with `for…of`:

```ts continue
const recent = arrayDeque({ items: ['a', 'b', 'c'] })

recent.at(0) // 'a'
recent.at(-1) // 'c'
for (const item of recent) console.log(item)
```

### Demo

Use the stream and smoothed value to see how a bounded queue handles a moving window.

Run `bun run demo:deque` from the repository root and choose a five- or ten-reading window.

![On a fixed latency trace, a five-reading rolling mean holds the 28 ms spike to at most 17 ms and falls once the spike leaves the window.](./figures/rolling-mean.png)

This example computes the rolling mean over a fixed trace. The shaded span marks the readings during which the spike is
in the window. The bounded deque returns the oldest value on eviction, so the update subtracts that value in constant
time. Use the numeric buffer for readings and the array layout for objects or mixed values.
[Moving-window workload](../../problems/sliding-window-minimum/README.md)

## Choose an implementation

| Elements                                    | Choose              |
| ------------------------------------------- | ------------------- |
| every element is a number                   | `float64ArrayDeque` |
| any element is an object, a string, or null | `arrayDeque`        |

`float64ArrayDeque` stores each number in a `Float64Array` slot, so the deque allocates nothing per element and the
runtime never boxes a value. It stores `NaN` and `-0` as given and rejects anything that is not a number, which a
`Float64Array` would otherwise coerce silently. On every numeric workload in the benchmark it runs at least as fast as
`arrayDeque`, and up to 3.9 times faster.

A forward-only queue whose largest size you know before you start, such as a breadth-first walk over a fixed set of
vertices, needs no deque: a pre-sized typed array with a head and a tail cursor never wraps or grows, and the benchmark
below shows it is about four times faster than `float64ArrayDeque`.

`DEQUE_KINDS` lists every `kind`, and `__DEQUE_LAYOUTS` maps each kind to its factory, so a sweep covers a layout added
later without an edit. The table's factories share the signature both layouts fit, which takes and returns numbers; call
`arrayDeque` directly for any other element type:

```ts
import { DEQUE_KINDS, __DEQUE_LAYOUTS } from 'knotkit/deque'

for (const kind of DEQUE_KINDS) {
  const deque = __DEQUE_LAYOUTS[kind]({ capacity: 3, items: [1, 2, 3, 4] })
  console.log(kind, [...deque]) // [2, 3, 4]
}
```

## API

`arrayDeque<A>(options?)` returns `Deque<A>`, and `float64ArrayDeque(options?)` returns `Deque<number>`. They share one
options record:

| Option     | Description                                                                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`    | Elements pushed at the back in iteration order as the deque is built. With `capacity`, only the last `capacity` of them remain; the rest are evicted silently   |
| `capacity` | The most elements the deque holds; a push onto a full deque evicts the opposite end. `Infinity`, or a positive safe integer no larger than `DEQUE_MAX_CAPACITY` |

| Member              | Description                                                                                                           | Complexity                |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `kind`              | `'array'` or `'float64-array'`                                                                                        | O(1)                      |
| `size`              | Elements held. The deque is empty when this is `0`                                                                    | O(1)                      |
| `capacity`          | The bound, or `Infinity` for a deque that grows without bound                                                         | O(1)                      |
| `pushBack(value)`   | Add at the back. Returns the element evicted from the front when full, otherwise `undefined`                          | O(1) amortized            |
| `pushFront(value)`  | Add at the front. Returns the element evicted from the back when full, otherwise `undefined`                          | O(1) amortized            |
| `popBack()`         | Remove and return the back element (`A`); `EMPTY` when empty                                                          | O(1)                      |
| `popFront()`        | Remove and return the front element (`A`); `EMPTY` when empty                                                         | O(1)                      |
| `peekBack()`        | Return the back element without removing it (`A`); `EMPTY` when empty                                                 | O(1)                      |
| `peekFront()`       | Return the front element without removing it (`A`); `EMPTY` when empty                                                | O(1)                      |
| `at(index)`         | Return the element (`A`) at `index` from the front, or from the back when negative; `INVALID_INDEX` when out of range | O(1)                      |
| `clear()`           | Remove every element and release the storage that held them; keeps `capacity`                                         | O(1)                      |
| `values()`          | Iterate front to back, lazily                                                                                         | O(1) per step, O(n) total |
| `[Symbol.iterator]` | The same function as `values`, so `for (const value of deque)` works                                                  | O(1) per step, O(n) total |

An iterator throws `MODIFIED_DURING_ITERATION` from the next step taken after any push, pop, eviction, or `clear` since
it was created, instead of skipping or repeating elements. Reads (`at`, `peek*`, `size`) never invalidate it, and an
iterator that has finished stays finished.

`DEQUE_MAX_CAPACITY` is `2 ** 30`, the most elements a deque can hold. It is an upper bound, not a promise: a runtime
may refuse storage that large, as Bun refuses a `Float64Array` of `2 ** 30` elements, and the push that would need it
then throws `MAX_CAPACITY_EXCEEDED` and leaves the deque unchanged. `arrayDeque` stops earlier, at `2 ** 25` elements:
past that V8 no longer backs an array with a flat buffer and filling one takes seconds, and running out of memory while
filling it cannot be caught, so the layout refuses before it tries. Use `float64ArrayDeque` for a longer numeric queue.

## Errors

`DequeInvalidInputError` is exported from `knotkit/deque` and extends `InvalidInputError` from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit). It carries `moduleName: 'knotkit/deque'`, the `_tag`
`'InvalidInputError'`, and a `code` from `DEQUE_INVALID_INPUT_ERROR_CODES`. `DEQUE_ERROR_CODES` and `DequeErrorCode` are
derived from that list. A rejected call leaves the deque unchanged.

```ts
import { arrayDeque, DequeInvalidInputError } from 'knotkit/deque'

const jobs = arrayDeque<string>()

try {
  jobs.popFront()
} catch (error) {
  if (error instanceof DequeInvalidInputError) {
    // error.code === 'EMPTY'
  }
}
```

| Class                    | Code                        | Raised when                                                                                        |
| ------------------------ | --------------------------- | -------------------------------------------------------------------------------------------------- |
| `DequeInvalidInputError` | `EMPTY`                     | `popBack`, `popFront`, `peekBack`, or `peekFront` is called on an empty deque                      |
| `DequeInvalidInputError` | `INVALID_CAPACITY`          | `capacity` is not `Infinity` or a positive safe integer no larger than `DEQUE_MAX_CAPACITY`        |
| `DequeInvalidInputError` | `INVALID_VALUE`             | A push or `items` holds `undefined`, or, for `float64ArrayDeque`, anything but a number            |
| `DequeInvalidInputError` | `INVALID_INDEX`             | `at` is given a non-integer, or an index outside `-size..size-1`                                   |
| `DequeInvalidInputError` | `MAX_CAPACITY_EXCEEDED`     | A push would grow past `DEQUE_MAX_CAPACITY`, or the runtime refuses the larger storage             |
| `DequeInvalidInputError` | `MODIFIED_DURING_ITERATION` | An iterator is stepped after the deque was pushed to, popped from, or cleared since it was created |

## Performance

These figures are historical; re-run `bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts`
from `packages/deque` on the target hardware before using them for a runtime decision. Each number is the mean in
milliseconds per sample, over 50 samples, or 10 for the rows whose `Array` baseline is quadratic. Every sample builds
its deque from empty, so growth is included. Inputs are a fixed sequence of integers below 2^20.

Measured on an Apple M1 Pro, macOS 14.4.1, arm64, Bun 1.4.0 running Vitest.

| Workload                                               | `float64-array` | `array` |            `Array` baseline | Pre-sized `Int32Array` cursors |
| ------------------------------------------------------ | --------------: | ------: | --------------------------: | -----------------------------: |
| First-in first-out, 1,000 in then out                  |           0.053 |   0.112 |             0.068 (`shift`) |                          0.016 |
| First-in first-out, 100,000 in then out                |            3.95 |   10.30 |            814.83 (`shift`) |                           0.85 |
| Sliding-window sum, window 1,000, 100,000 values       |            2.14 |    2.27 |              3.99 (`shift`) |                                |
| Both ends, 100,000 pushes and 33,333 pops, alternating |            2.31 |    8.95 | 342.82 (`unshift`, `shift`) |                                |
| `for…of` over 100,000 elements                         |            1.81 |    2.13 |            0.64 (iteration) |                                |

What the table supports:

- Past a few thousand elements, both layouts beat an `Array` used as a queue by two orders of magnitude, because `shift`
  and `unshift` move every remaining element. At 1,000 elements the engine's own `shift` is competitive with
  `arrayDeque`, and only `float64ArrayDeque` beats it.
- `float64ArrayDeque` is never slower than `arrayDeque` on these workloads, and is 2.6 times faster on the
  100,000-element queue and 3.9 times on both-ends traffic, where `arrayDeque` pays for boxed numbers and for copying
  them on every doubling.
- A pre-sized cursor queue is three to five times faster than `float64ArrayDeque` when the queue only moves forward and
  its largest size is known. It is the cost floor, not a competitor: it cannot wrap, grow, pop at the back, or evict.
- Iteration through a generator costs about three times a plain `Array` walk.

## How it works

Both layouts run over one ring buffer. Storage is always a power of two in length, so the element at offset `i` from the
front lives at `(head + i) & (length - 1)` and wrapping costs one AND instead of a modulo. Pushing at the back writes
past the last element; pushing at the front moves `head` back one slot, wrapping to the end of storage.

```text
pushBack a, b, c, d, e, f; popFront twice; pushBack g, h, i; storage length 8

index:  0    1    2    3    4    5    6    7
slot:   i    .    c    d    e    f    g    h
                  ^ head = 2, size = 7
```

When the ring is full, storage doubles and the elements are copied out in order, with the front landing at index 0, so
every push is O(1) amortized. A bounded deque never grows past the power of two that covers its `capacity`, and starts
small: `capacity: 1_000_000` allocates eight slots until it fills. At capacity, a push removes the opposite end first
and then writes, so it never grows. Storage shrinks only on `clear`, which swaps in fresh minimum storage rather than
overwriting the old.

`arrayDeque` overwrites a slot with `undefined` when it pops or evicts from it, so the deque never keeps alive an
element it no longer holds. `float64ArrayDeque` holds no references and skips that write.

Every push, pop, eviction, and `clear` increments a modification counter. An iterator records the counter when it is
created and compares it on every step, which is how a walk detects a change underneath it in O(1).

## References

- [`VecDeque`](https://doc.rust-lang.org/std/collections/struct.VecDeque.html), the Rust standard library's ring-buffer
  deque, which this package's growth and no-automatic-shrink policy follow.
- [`ArrayDeque`](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/ArrayDeque.html), Java's
  power-of-two ring-buffer deque with fail-fast iterators.

## License

`knotkit/deque` is available under the [MIT License](../LICENSE).

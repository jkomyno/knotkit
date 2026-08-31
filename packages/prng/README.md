# `@knotkit/prng`

[![npm version](https://img.shields.io/npm/v/@knotkit/prng?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/prng)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/prng?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Fprng)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Fprng&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Fprng)

`@knotkit/prng` provides seeded pseudorandom number generators and unbiased integer sampling for work that needs
repeatable output. It exposes SplitMix32 for 32-bit draws in `[0, 1)` and xoroshiro128\*\* for unsigned 64-bit output,
each paired with a sampler that matches its draw width.

## Install

```bash
bun add @knotkit/prng
```

## Use

### SplitMix32

```ts
import { splitmix32 } from '@knotkit/prng'

const random = splitmix32(42)

random() // 0.12848330102860928
random() // 0.03353364090435207
```

Each generator keeps its own private state. Reusing a seed replays the same sequence. Every call runs in constant time,
mutates that private state, and returns a number in `[0, 1)`.

The seed is coerced to a signed 32-bit integer. Fractional values are truncated, and integers that differ by a multiple
of 2^32 produce the same sequence.

SplitMix32 is not cryptographically secure. Use
[`crypto.getRandomValues()`](https://developer.mozilla.org/docs/Web/API/Crypto/getRandomValues) when values must be
unpredictable.

### xoroshiro128\*\*

```ts
import { xoroshiro128StarStar } from '@knotkit/prng'

const random = xoroshiro128StarStar([1n, 2n])

random.next() // 0x1680n
random.next() // 0x16c3804380n
```

xoroshiro128\*\* keeps two unsigned 64-bit state words and returns an unsigned 64-bit `bigint` from each `next()` call.
Input words are reduced modulo 2^64 and must not both reduce to zero. The generator also exposes `jump()` and
`longJump()`, which advance its private state by 2^64 and 2^96 outputs respectively, making reproducible non-overlapping
subsequences available for parallel work.

The generator matches the xoroshiro128\*\* 1.0 transition and output function. It has a period of 2^128 - 1, but its
authors recommend its 128-bit state only for mild parallelism. It is not cryptographically secure.

### Sample an integer

```ts
import { splitmix32, uniformInt } from '@knotkit/prng'

const random = splitmix32(42)
const dieRoll = uniformInt(random, 6) + 1
```

`uniformInt(random, upperExclusive)` returns an integer in `0..upperExclusive - 1`. The bound must be an integer from 1
through 2^32, and the random source must return values in `[0, 1)`. It uses rejection sampling over 32-bit draws rather
than a biased direct remainder.

### Sample a 64-bit integer

```ts
import { uniformInt64, xoroshiro128StarStar } from '@knotkit/prng'

const random = xoroshiro128StarStar([1n, 2n])
const dieRoll = uniformInt64(random.next, 6n) + 1n
```

The two generators produce different draw types, so each has its own sampler. `splitmix32` returns a `RandomSource`, a
`() => number` in `[0, 1)`, which feeds `uniformInt`. `xoroshiro128StarStar(...).next` is a `RandomSource64`, a
`() => bigint` in `[0, 2^64)`, which feeds `uniformInt64`. The two are deliberately not interchangeable: routing a
64-bit draw through a `[0, 1)` double would discard bits and cap exact bounds at 2^32.

`uniformInt64(random, upperExclusive)` returns a `bigint` in `0..upperExclusive - 1`. The bound must be a `bigint` from
1 through 2^64. It uses the same rejection sampling as `uniformInt`, over 64-bit draws.

## API

| Export                                 | Returns                | Description                                                          | Complexity                  |
| -------------------------------------- | ---------------------- | -------------------------------------------------------------------- | --------------------------- |
| `splitmix32(seed)`                     | `() => number`         | Seeded 32-bit generator; each call yields a value in `[0, 1)`        | O(1) per draw               |
| `xoroshiro128StarStar(initialState)`   | `Xoroshiro128StarStar` | Seeded 128-bit-state generator over unsigned 64-bit `bigint` output  | O(1) per draw               |
| `uniformInt(random, upperExclusive)`   | `number`               | Unbiased integer in `0..upperExclusive - 1` from a `RandomSource`    | Fewer than 2 draws expected |
| `uniformInt64(random, upperExclusive)` | `bigint`               | Unbiased `bigint` in `0..upperExclusive - 1` from a `RandomSource64` | Fewer than 2 draws expected |

`RandomSource` is `() => number` returning values in `[0, 1)`; `RandomSource64` is `() => bigint` returning values in
`[0, 2^64)`. `Xoroshiro128StarStarState` is the `readonly [bigint, bigint]` initial state.

`Xoroshiro128StarStar` members:

| Member       | Description                                              | Complexity            |
| ------------ | -------------------------------------------------------- | --------------------- |
| `kind`       | Implementation discriminant, `'xoroshiro128**'`          | O(1)                  |
| `next()`     | Advances the state once, returns an unsigned 64-bit draw | O(1)                  |
| `jump()`     | Advances the state by 2^64 outputs                       | 128 state transitions |
| `longJump()` | Advances the state by 2^96 outputs                       | 128 state transitions |

Both generators mutate private closure state on every draw, so one instance is not safe to share across concurrent
consumers that must each replay a sequence. `uniformInt` and `uniformInt64` are pure with respect to their own state —
they hold none — but they advance the injected source once per consumed draw, including rejected ones.

Neither generator is cryptographically secure, and neither sampler makes its source so.

## Errors

PRNG validation failures throw `PrngInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying
`packageName: '@knotkit/prng'`, `_tag: 'InvalidInputError'`, and one of the codes in `PRNG_INVALID_INPUT_ERROR_CODES`.
`PrngErrorCode` is the package-wide union, which is currently identical because PRNG has no parse errors.

```ts
import { PrngInvalidInputError, splitmix32, uniformInt } from '@knotkit/prng'

try {
  uniformInt(splitmix32(42), 0)
} catch (error) {
  if (error instanceof PrngInvalidInputError) {
    error.code // 'INVALID_BOUND'
  }
}
```

| Class                   | Code                   | Thrown when                                                                                       |
| ----------------------- | ---------------------- | ------------------------------------------------------------------------------------------------- |
| `PrngInvalidInputError` | `INVALID_BOUND`        | A sampling bound outside `1..2^32` for `uniformInt`, or outside `1n..2^64` for `uniformInt64`     |
| `PrngInvalidInputError` | `INVALID_SOURCE_VALUE` | A consumed draw outside `[0, 1)` for `uniformInt`, or outside `[0, 2^64)` for `uniformInt64`      |
| `PrngInvalidInputError` | `INVALID_STATE`        | A xoroshiro128\*\* initial state that is not two bigint words, or whose words both reduce to zero |

Each consumed draw is validated where it is consumed, not once up front, because a stateful source can turn invalid
after earlier valid draws. `splitmix32` coerces its numeric seed and does not throw.

## Performance

Run the PRNG benchmarks with:

```bash
bun --bun run --filter @knotkit/prng bench
```

No measured figures are vendored in this repository for this package, so none are quoted here. Run the command on the
hardware and runtime you deploy to and read the numbers there.

The suite times two workloads per generator against fixed iteration counts, because a single draw completes in tens of
nanoseconds and time-based sampling would retain unbounded timing arrays: creating 10,000 generators and drawing each
one's first value, and drawing 100,000 values from a single existing generator. The SplitMix32 draw group carries an
unseeded `Math.random` bench beside it as the reference a caller would otherwise reach for; the xoroshiro128\*\* suite
runs a quarter of the samples, because a `bigint` draw costs materially more than a `number` draw.

What the source supports without measurement: every `splitmix32` draw is a fixed sequence of one addition, two
`Math.imul` calls, and three shifts and xors, with no allocation and no branch — constant time and constant space. Every
`xoroshiro128StarStar` draw is a fixed sequence of `bigint` rotations, shifts, xors, and three multiplications, also
constant time, but `bigint` arithmetic allocates where 32-bit `number` arithmetic does not. `jump()` and `longJump()`
each run exactly 128 state transitions in constant space. `uniformInt` and `uniformInt64` reject only the incomplete
high end of their draw range, which is always smaller than `upperExclusive`, so fewer than half of all draws are
rejected and the expected draw count per call stays below two.

## How it works

SplitMix32 advances a 32-bit state by `0x9e3779b9`, which is `floor(2^32 / phi)`. That increment is odd, hence coprime
to 2^32, so the Weyl sequence it generates visits every 32-bit state once before repeating. The state is then run
through a mixer built from xor-shifts and multiplications by the odd constants `0x21f0aaad` and `0x735a2d97`, found by
the hash-prospector search for low avalanche bias. Every step of the mixer is invertible over 32-bit values, so it
diffuses neighbouring states across the output bits without shortening the period. `Math.imul` and the bitwise operators
keep the arithmetic in 32 bits; the final unsigned conversion divided by 2^32 lands in `[0, 1)`.

xoroshiro128\*\* keeps two 64-bit words. Each `next()` computes its output from the first word alone — the `**`
scrambler, `rotl(state0 * 5, 7) * 9` — and then applies the linear transition with the reference parameters `a = 24`,
`b = 16`, `c = 37`. Output and transition are therefore independent: the scrambler never feeds back into the state. The
jump functions apply a fixed polynomial over that linear transition, accumulating the state words at each set bit across
128 transitions, which lands exactly 2^64 (or 2^96) outputs ahead without generating them.

Both samplers convert a raw draw into a bounded integer by rejection. `uniformInt` floors `random() * 2^32` into an
unsigned 32-bit draw and accepts it only below `floor(2^32 / bound) * bound`, the largest multiple of the bound that
fits; the remainder of an accepted draw is then exactly uniform. `uniformInt64` does the same over 2^64 with `bigint`
arithmetic and no floating-point step in between, which is why bounds above 2^32 stay exact.

## References

- [Fast Splittable Pseudorandom Number Generators](https://dl.acm.org/doi/10.1145/2660193.2660195), the 2014 paper by
  Steele, Lea, and Flood that introduced the SplitMix family.
- [hash-prospector](https://github.com/skeeto/hash-prospector), the search project behind the 32-bit mixing constants
  used here.
- [xoroshiro128\*\* 1.0](https://prng.di.unimi.it/xoroshiro128starstar.c), David Blackman and Sebastiano Vigna's
  public-domain reference implementation.

## License

`@knotkit/prng` is available under the [MIT License](./LICENSE).

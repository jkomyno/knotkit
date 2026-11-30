# `knotkit/prng`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/prng&style=flat-square)](https://bundlejs.com/?q=knotkit%2Fprng)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/prng/)

`knotkit/prng` provides seeded pseudorandom number generators and unbiased integer sampling: the same seed replays the
same sequence in browsers, Node.js, and Bun. It ships SplitMix32 for 32-bit draws in `[0, 1)` and xoroshiro128\*\* for
unsigned 64-bit `bigint` output, each paired with a rejection sampler that matches its draw width.

Use it for simulations, property tests, procedural generation, and any other workload that must be reproducible. Neither
generator is cryptographically secure; use
[`crypto.getRandomValues()`](https://developer.mozilla.org/docs/Web/API/Crypto/getRandomValues) when values must be
unpredictable.

## Install

```bash
npm install knotkit
```

`knotkit/prng` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { splitmix32, uniformInt } from 'knotkit/prng'

const random = splitmix32(42)

random() // 0.12848330102860928
random() // 0.03353364090435207
uniformInt(random, 6) + 1 // a fair die roll
```

xoroshiro128\*\* returns 64-bit `bigint` draws and feeds `uniformInt64`:

```ts
import { uniformInt64, xoroshiro128StarStar } from 'knotkit/prng'

const random = xoroshiro128StarStar([1n, 2n])

random.next() // 0x1680n
random.next() // 0x16c3804380n
uniformInt64(random.next, 6n) + 1n // a fair die roll as a bigint
```

### Demo

Use the replay to check that a seed reproduces the same face counts in a simulation.

Run from a repository checkout.

```sh
bun run demo:prng
```

![Per-face deviations from 1,000 in 6,000 seeded rolls. Seed 42 run twice gives identical counts, and every count for seeds 42 and 43 stays within two standard deviations of a fair die.](./figures/seeded-die-rolls.png)

This simulation draws integers through `uniformInt` using SplitMix32 at seed 42, replays that seed, and compares it with
seed 43. Choose the xoroshiro128\*\* scenario to repeat the die-roll experiment with `uniformInt64`.

## API

| Export                                 | Returns                | Description                                                          | Complexity                  |
| -------------------------------------- | ---------------------- | -------------------------------------------------------------------- | --------------------------- |
| `splitmix32(seed)`                     | `() => number`         | Seeded 32-bit generator; each call yields a value in `[0, 1)`        | O(1) per draw               |
| `xoroshiro128StarStar(initialState)`   | `Xoroshiro128StarStar` | Seeded 128-bit-state generator over unsigned 64-bit `bigint` output  | O(1) per draw               |
| `uniformInt(random, upperExclusive)`   | `number`               | Unbiased integer in `0..upperExclusive - 1` from a `RandomSource`    | Fewer than 2 draws expected |
| `uniformInt64(random, upperExclusive)` | `bigint`               | Unbiased `bigint` in `0..upperExclusive - 1` from a `RandomSource64` | Fewer than 2 draws expected |

`RandomSource` is `() => number` returning values in `[0, 1)`; `RandomSource64` is `() => bigint` returning values in
`[0, 2^64)`. The two are not interchangeable: `splitmix32` returns a `RandomSource` that feeds `uniformInt`, and
`xoroshiro128StarStar(...).next` is a `RandomSource64` that feeds `uniformInt64`. Routing a 64-bit draw through a
`[0, 1)` double would discard bits and cap exact bounds at 2^32.

`splitmix32` coerces its seed to a signed 32-bit integer: fractional values are truncated, and integers that differ by a
multiple of 2^32 produce the same sequence. `uniformInt` accepts a bound from 1 through 2^32; `uniformInt64` accepts a
`bigint` bound from 1 through 2^64.

`xoroshiro128StarStar` takes a `Xoroshiro128StarStarState`, a `readonly [bigint, bigint]`. Input words are reduced
modulo 2^64 and must not both reduce to zero. It matches the xoroshiro128\*\* 1.0 transition and output function, with a
period of 2^128 - 1; its authors recommend its 128-bit state only for mild parallelism.

| Member       | Description                                              | Complexity            |
| ------------ | -------------------------------------------------------- | --------------------- |
| `kind`       | Implementation discriminant, `'xoroshiro128-star-star'`  | O(1)                  |
| `next()`     | Advances the state once, returns an unsigned 64-bit draw | O(1)                  |
| `jump()`     | Advances the state by 2^64 outputs                       | 128 state transitions |
| `longJump()` | Advances the state by 2^96 outputs                       | 128 state transitions |

`jump()` and `longJump()` make reproducible non-overlapping subsequences available for parallel work.

Both generators mutate private state on every draw, so one instance is not safe to share across concurrent consumers
that must each replay a sequence. `uniformInt` and `uniformInt64` hold no state of their own but advance the injected
source once per consumed draw, including rejected ones.

## Errors

Validation failures throw `PrngInvalidInputError`, an `InvalidInputError` from
[`knotkit/errors`](https://www.npmjs.com/package/knotkit) carrying `moduleName: 'knotkit/prng'` and a code from
`PRNG_INVALID_INPUT_ERROR_CODES`; `PRNG_ERROR_CODES` and `PrngErrorCode` are the package-wide aggregates.

```ts
import { isInvalidInputError } from 'knotkit/errors'
import { splitmix32, uniformInt } from 'knotkit/prng'

try {
  uniformInt(splitmix32(42), 0)
} catch (error) {
  if (isInvalidInputError(error) && error.moduleName === 'knotkit/prng') {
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

The benchmark suite times generator construction plus first draw and bulk draws from one generator, for both generators,
with an unseeded `Math.random` reference beside SplitMix32. No measured figures are vendored; run
`bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/prng` on the hardware
and runtime you deploy to.

## How it works

SplitMix32 advances a 32-bit state by `0x9e3779b9`, which is `floor(2^32 / phi)`. That increment is odd, hence coprime
to 2^32, so the Weyl sequence it generates visits every 32-bit state once before repeating. The state is then run
through a mixer built from xor-shifts and multiplications by the odd constants `0x21f0aaad` and `0x735a2d97`, found by
the hash-prospector search for low avalanche bias. `Math.imul` and the bitwise operators keep the arithmetic in 32 bits;
the final unsigned conversion divided by 2^32 lands in `[0, 1)`.

xoroshiro128\*\* keeps two 64-bit words. Each `next()` computes its output from the first word alone — the `**`
scrambler, `rotl(state0 * 5, 7) * 9` — and then applies the linear transition with the reference parameters `a = 24`,
`b = 16`, `c = 37`. The jump functions apply a fixed polynomial over that linear transition, accumulating the state
words at each set bit across 128 transitions, which lands exactly 2^64 (or 2^96) outputs ahead without generating them.

Both samplers convert a raw draw into a bounded integer by rejection. `uniformInt` floors `random() * 2^32` into an
unsigned 32-bit draw and accepts it only below `floor(2^32 / bound) * bound`, the largest multiple of the bound that
fits; the remainder of an accepted draw is then exactly uniform. `uniformInt64` does the same over 2^64 with `bigint`
arithmetic and no floating-point step in between, which is why bounds above 2^32 stay exact. The rejected region is
always smaller than the bound, so the expected draw count per call stays below two.

The hypothesis-test integration suite checks the high and low bytes, consecutive pairs, and floating-point outputs of
both generators at fixed seeds. Its broken-low-byte control preserves the high-byte result and is detected by the
low-byte test. [Generator tests](../hypothesis-test/__tests__/integration/prng.test.ts)

## References

- [Fast Splittable Pseudorandom Number Generators](https://dl.acm.org/doi/10.1145/2660193.2660195), the 2014 paper by
  Steele, Lea, and Flood that introduced the SplitMix family.
- [hash-prospector](https://github.com/skeeto/hash-prospector), the search project behind the 32-bit mixing constants
  used here.
- [xoroshiro128\*\* 1.0](https://prng.di.unimi.it/xoroshiro128starstar.c), David Blackman and Sebastiano Vigna's
  public-domain reference implementation.

## License

`knotkit/prng` is available under the [MIT License](../LICENSE).

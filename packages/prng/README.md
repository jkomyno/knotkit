# `@knotkit/prng`

`@knotkit/prng` provides seeded pseudorandom number generators and unbiased integer sampling for work that needs repeatable output. It exposes SplitMix32 for 32-bit floating-point draws and xoroshiro128\*\* for unsigned 64-bit output.

## Install

```bash
pnpm add @knotkit/prng
```

## Use SplitMix32

```ts
import { splitmix32 } from '@knotkit/prng'

const random = splitmix32(42)

random() // 0.12848330102860928
random() // 0.03353364090435207
```

Each generator keeps its own private state. Reusing a seed replays the same sequence. Every call runs in constant time, mutates that private state, and returns a number in `[0, 1)`.

The seed is coerced to a signed 32-bit integer. Fractional values are truncated, and integers that differ by a multiple of 2^32 produce the same sequence.

SplitMix32 is not cryptographically secure. Use [`crypto.getRandomValues()`](https://developer.mozilla.org/docs/Web/API/Crypto/getRandomValues) when values must be unpredictable.

## Use xoroshiro128\*\*

```ts
import { xoroshiro128StarStar } from '@knotkit/prng'

const random = xoroshiro128StarStar([1n, 2n])

random.next() // 0x1680n
random.next() // 0x16c3804380n
```

xoroshiro128\*\* keeps two unsigned 64-bit state words and returns an unsigned 64-bit `bigint` from each `next()` call. Input words are reduced modulo 2^64 and must not both reduce to zero. The generator also exposes `jump()` and `longJump()`, which advance its private state by 2^64 and 2^96 outputs respectively, making reproducible non-overlapping subsequences available for parallel work.

The generator matches the xoroshiro128\*\* 1.0 transition and output function. It has a period of 2^128 - 1, but its authors recommend its 128-bit state only for mild parallelism. It is not cryptographically secure.

## Sample an integer

```ts
import { splitmix32, uniformInt } from '@knotkit/prng'

const random = splitmix32(42)
const dieRoll = uniformInt(random, 6) + 1
```

`uniformInt(random, upperExclusive)` returns an integer in `0..upperExclusive - 1`. The bound must be an integer from 1 through 2^32, and the random source must return values in `[0, 1)`. It uses rejection sampling over 32-bit draws rather than a biased direct remainder.

## Errors

PRNG validation failures throw `PrngInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying `packageName: '@knotkit/prng'`, `_tag: 'InvalidInputError'`, and one of the codes in `PRNG_INVALID_INPUT_ERROR_CODES`. `INVALID_BOUND` reports an out-of-range sampling bound, `INVALID_SOURCE_VALUE` reports a random source value outside `[0, 1)`, and `INVALID_STATE` reports a xoroshiro128\*\* initial state that is not two bigint words or whose words both reduce to zero modulo 2^64. `PrngErrorCode` is the package-wide union, which is currently identical because PRNG has no parse errors. SplitMix32 coerces its numeric seed and does not throw.

## References

- [Fast Splittable Pseudorandom Number Generators](https://dl.acm.org/doi/10.1145/2660193.2660195), the 2014 paper by Steele, Lea, and Flood that introduced the SplitMix family.
- [hash-prospector](https://github.com/skeeto/hash-prospector), the search project behind the 32-bit mixing constants used here.
- [xoroshiro128\*\* 1.0](https://prng.di.unimi.it/xoroshiro128starstar.c), David Blackman and Sebastiano Vigna's public-domain reference implementation.

## License

`@knotkit/prng` is available under the [MIT License](./LICENSE).

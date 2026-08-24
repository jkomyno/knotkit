# `@knotkit/prng`

`@knotkit/prng` provides seeded pseudorandom number generators and unbiased integer sampling for work that needs repeatable output. It exposes SplitMix32, a 32-bit generator suited to simulations, procedural generation, and deterministic test fixtures.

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

## Sample an integer

```ts
import { splitmix32, uniformInt } from '@knotkit/prng'

const random = splitmix32(42)
const dieRoll = uniformInt(random, 6) + 1
```

`uniformInt(random, upperExclusive)` returns an integer in `0..upperExclusive - 1`. The bound must be an integer from 1 through 2^32, and the random source must return values in `[0, 1)`. It uses rejection sampling over 32-bit draws rather than a biased direct remainder.

## Errors

`uniformInt` throws `PrngInvalidInputError`, a `@knotkit/errors` `InvalidInputError` carrying `packageName: '@knotkit/prng'`, `_tag: 'InvalidInputError'`, and one of the codes in `PRNG_INVALID_INPUT_ERROR_CODES`: `INVALID_BOUND` for an out-of-range bound and `INVALID_SOURCE_VALUE` when the random source returns a value outside `[0, 1)`. `PrngErrorCode` is the package-wide union, which is currently identical because PRNG has no parse errors. The generators never throw; a seed is coerced rather than validated.

## References

- [Fast Splittable Pseudorandom Number Generators](https://dl.acm.org/doi/10.1145/2660193.2660195), the 2014 paper by Steele, Lea, and Flood that introduced the SplitMix family.
- [hash-prospector](https://github.com/skeeto/hash-prospector), the search project behind the 32-bit mixing constants used here.

## License

`@knotkit/prng` is available under the [MIT License](./LICENSE).

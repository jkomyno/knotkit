# `@knotkit/distribution`

Build distributions for probability calculations, quantiles, moments, and reproducible random draws.

## Install

```bash
npm install @knotkit/distribution
```

`@knotkit/distribution` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

```ts
import { Probability, poissonDistribution } from '@knotkit/distribution'
import { splitmix32 } from '@knotkit/prng'

const calls = poissonDistribution({ mean: 3 })
calls.cumulativeProbability(5)
calls.quantile(Probability.make(0.95))
calls.draw(splitmix32(20261119))
```

Wrap a probability at the input boundary with `Probability.make(0.95)`. A distribution's probability outputs already
have this type and can be passed directly to its quantile operation.

## API

The shared `ContinuousDistribution` and `DiscreteDistribution` interfaces expose cumulative and survival probabilities,
quantiles, and seeded draws. Discrete distributions expose probability mass, and continuous distributions expose
density. The discrete families are Poisson, binomial, geometric, and hypergeometric. The geometric distribution counts
failures before the first success. The continuous families are normal, log-normal, gamma, exponential, chi-squared,
beta, and uniform. Gamma and exponential accept a rate, the reciprocal of scale.

## Errors

`Probability.make` throws `DistributionInvalidInputError` with code `INVALID_PROBABILITY` for values outside the closed
unit interval. Distributions report errors using the closed `DISTRIBUTION_ERROR_CODES` list.

## Performance

Run `bun --bun run --filter @knotkit/distribution bench` to compare draw rates across sampler regimes.
[Benchmark cases](./__tests__/bench/distribution.bench.ts)

## License

[MIT](./LICENSE)

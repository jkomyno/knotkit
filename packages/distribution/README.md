# `@knotkit/distribution`

Build distributions for probability calculations, quantiles, moments, and reproducible random draws.

## Install

```bash
npm install @knotkit/distribution
```

`@knotkit/distribution` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

## Use

Wrap a probability at the input boundary with `Probability.make(0.95)`. A distribution's probability outputs already
have this type and can be passed directly to its quantile operation.

## API

The shared `ContinuousDistribution` and `DiscreteDistribution` interfaces expose cumulative and survival probabilities,
quantiles, and seeded draws. Discrete distributions expose probability mass, and continuous distributions expose
density.

## Errors

`Probability.make` throws `DistributionInvalidInputError` with code `INVALID_PROBABILITY` for values outside the closed
unit interval. Distributions report errors using the closed `DISTRIBUTION_ERROR_CODES` list.

## License

[MIT](./LICENSE)

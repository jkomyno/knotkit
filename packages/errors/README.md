# `knotkit/errors`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/errors&style=flat-square)](https://bundlejs.com/?q=knotkit%2Ferrors)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)

`knotkit/errors` provides the base error classes and guards every other `knotkit` module throws from. Use it to catch
any Knotkit error without knowing which package raised it, then read its package, category, and exact code.

## Install

```bash
npm install knotkit
```

`knotkit/errors` is ESM only and runs in browsers, Node.js 22.12 and later, and Bun.

Every module throws from these classes. Import `knotkit/errors` to reference the base classes or guards in a `catch`
clause.

## Use

Every Knotkit error extends `KnotkitError`, which extends `Error`. `moduleName` identifies the throwing package, `_tag`
the failure category, and `code` the exact cause. Error transports decide which custom fields they preserve, so
serialize an explicit error envelope when these fields must cross a process or realm boundary.

```ts
import { isKnotkitError, isParseError } from 'knotkit/errors'
import { deserializeSnapshotSet } from 'knotkit/snapshot-set/wire'

try {
  deserializeSnapshotSet(payload)
} catch (error) {
  if (isParseError(error)) {
    console.error('rejected payload:', error.moduleName, error.code)
  } else if (isKnotkitError(error)) {
    console.error(error.moduleName, error._tag, error.code, error.message)
  } else {
    throw error
  }
}
```

### Demo

Compare the codes returned for deliberate input mistakes and malformed data.

Run from a repository checkout.

```sh
bun run demo:errors
```

![Example inputs produce two invalid-input errors and one parse error.](./figures/failure-categories.png)

The demo classifies three deliberately bad inputs through the public guards and prints each module and error code.

## API

| Export                    | Description                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `KnotkitError`            | Abstract base of every Knotkit error. Declares `moduleName`, `_tag`, and `code`.            |
| `InvalidInputError<Code>` | Abstract base for a caller passing an argument or object that violates a public contract.   |
| `ParseError<Code>`        | Abstract base for decoding a serialized payload that is malformed or fails validation.      |
| `isKnotkitError`          | Structural guard for any Knotkit error; narrows to `KnotkitErrorShape`.                     |
| `isInvalidInputError`     | Structural guard for the `InvalidInputError` category; narrows to `InvalidInputErrorShape`. |
| `isParseError`            | Structural guard for the `ParseError` category; narrows to `ParseErrorShape`.               |
| `assertElements`          | Package-author utility that validates and narrows an array with a caller-provided guard.    |
| `safeString`              | Package-author utility that formats hostile unknown values without throwing.                |

Both category classes are abstract and generic over `Code`, a package's closed union of string-literal error codes for
that category. A throwing package extends the categories it needs; for example, `SnapshotSetParseError` fixes `Code` to
`SnapshotSetParseErrorCode` and `moduleName` to `knotkit/snapshot-set`. Each package also exports a combined `ErrorCode`
union for callers that do not need category-level precision.

The three `is*` guards check `moduleName`, `_tag`, `code`, and `message` structurally, so they recognise an error thrown
by a duplicate copy of a package or one that crossed a realm boundary, where `instanceof KnotkitError` would report a
false negative. Prefer them over comparing `_tag` by hand.

`assertElements` throws the `KnotkitError` returned by `makeError` for the first value rejected by the supplied type
guard and otherwise narrows the whole readonly array. `safeString` returns `"[unstringifiable]"` when an unknown value's
coercion throws, so validation keeps control of the error class and code exposed to callers.

## Performance

These timings bound the cost the base classes add to a caller's failure path, and the cost of the guards that replace
`instanceof`. They are standalone measurements, not comparisons with other error libraries.

Measured on an Apple M4 Pro, macOS 14.4, arm64, Node.js 26.13.1. Each value is the median of the final-repeat p50
latencies from three repeats in one process, running `__tests__/bench/errors.bench.ts`. Times are milliseconds per
workload invocation; the batch size is in the workload name, so divide by it for a per-error figure.

| Workload                                 | Task                             |  Batch |   p50 ms |
| ---------------------------------------- | -------------------------------- | -----: | -------: |
| Construction                             | `new Error`                      |  1,000 | 0.001137 |
| Construction                             | `new InvalidInputError` subclass |  1,000 | 0.001540 |
| Construction                             | `new ParseError` subclass        |  1,000 | 0.001519 |
| Classification                           | `instanceof` subclass            | 20,000 | 0.000149 |
| Classification                           | `isInvalidInputError`            | 20,000 | 0.002038 |
| Classification                           | `isKnotkitError`                 | 20,000 | 0.002329 |
| Formatting a plain value                 | `String(value)`                  | 20,000 | 0.000389 |
| Formatting a plain value                 | `safeString(value)`              | 20,000 | 0.000876 |
| Formatting a value whose toString throws | `safeString(value)`              | 20,000 | 0.038466 |

Two readings matter when choosing a guard. The structural guard costs roughly fifteen times an `instanceof` check on
errors from this realm, which is the price of answering correctly for an error that crossed a realm or came from a
duplicate copy of a package; use `instanceof` when both sides are known to be this copy, and the guard at every boundary
the caller does not control. `safeString` costs about twice `String` on a well-behaved value and never throws into the
caller, but a `toString` that does throw costs about forty times more than the plain path, because the throw itself is
what is being paid for.

Run it from `packages/errors`:

```bash
node ../../node_modules/vitest/vitest.mjs bench --run __tests__/bench/errors.bench.ts \
  --repeats 3 --no-file-parallelism --reporter=json --outputFile=errors-bench.json
```

Invoke Node directly for V8 measurements; wrapping the command in `bun --bun run` can launch Bun benchmark workers.
Re-measure on your deployment hardware and keep generated reports local.

## License

`knotkit/errors` is available under the [MIT License](./LICENSE).

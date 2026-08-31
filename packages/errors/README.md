# `@knotkit/errors`

[![npm version](https://img.shields.io/npm/v/@knotkit/errors?style=flat-square&color=blue)](https://www.npmjs.com/package/@knotkit/errors)
[![bundle size](https://img.shields.io/bundlejs/size/@knotkit/errors?style=flat-square)](https://bundlejs.com/?q=@knotkit%2Ferrors)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3D@knotkit%2Ferrors&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=@knotkit%2Ferrors)

`@knotkit/errors` provides the base error classes every other `@knotkit/*` package throws from. It exists so a caller
can catch a Knotkit error without knowing which package raised it, then inspect its package, category, and exact cause
without relying on class identity.

## Install

```bash
bun add @knotkit/errors
```

Published packages that throw knotkit errors declare this as a dependency; you only need it directly to reference the
base classes in a `catch` clause.

## Use

Every Knotkit error extends `KnotkitError`, which extends `Error`. `packageName` identifies the throwing package, `_tag`
identifies the failure category, and `code` identifies the exact cause. These fields support structural inspection
without depending on a package-specific subclass identity. Error transports decide which custom fields they preserve, so
serialize an explicit error envelope when these discriminants must cross a process or realm boundary.

```ts
import { KnotkitError } from '@knotkit/errors'
import { deserializeSnapshotSet } from '@knotkit/snapshot-set'

try {
  deserializeSnapshotSet(payload)
} catch (error) {
  if (error instanceof KnotkitError) {
    console.error(error.packageName, error._tag, error.code, error.message)
  } else {
    throw error
  }
}
```

## API

| Export                    | Description                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `KnotkitError`            | Abstract base of every Knotkit error. Declares `packageName`, `_tag`, and `code`.         |
| `InvalidInputError<Code>` | Abstract base for a caller passing an argument or object that violates a public contract. |
| `ParseError<Code>`        | Abstract base for decoding a serialized payload that is malformed or fails validation.    |
| `assertElements`          | Package-author utility that validates and narrows an array with a caller-provided guard.  |
| `safeString`              | Package-author utility that formats hostile unknown values without throwing.              |

Both category classes are abstract and generic over `Code`, a package's closed union of string-literal error codes for
that category. A throwing package extends the categories it needs — for example, `SnapshotSetParseError` fixes `Code` to
`SnapshotSetParseErrorCode` and fixes `packageName` to `@knotkit/snapshot-set`. Each package also exports a combined
`ErrorCode` union for callers that do not need category-level precision.

`assertElements` is intentionally public for Knotkit package authors. It throws the `KnotkitError` returned by
`makeError` for the first value rejected by the supplied type guard; otherwise it narrows the whole readonly array.

`safeString` is the corresponding package-author utility for error messages. It returns `"[unstringifiable]"` when an
unknown value's coercion throws, so validation keeps control of the error class and code exposed to callers.

## License

`@knotkit/errors` is available under the [MIT License](./LICENSE).

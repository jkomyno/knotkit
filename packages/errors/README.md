# `knotkit/errors`

[![npm version](https://img.shields.io/npm/v/knotkit?style=flat-square&color=blue)](https://www.npmjs.com/package/knotkit)
[![bundle size](https://deno.bundlejs.com/badge?q=knotkit/errors&style=flat-square)](https://bundlejs.com/?q=knotkit%2Ferrors)
[![install size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpackagephobia.com%2Fv2%2Fapi.json%3Fp%3Dknotkit&query=%24.install.pretty&label=install%20size&style=flat-square)](https://packagephobia.com/result?p=knotkit)
[![docs](https://img.shields.io/badge/docs-knotkit.jkomyno.dev-137a47?style=flat-square)](https://knotkit.jkomyno.dev/modules/errors/)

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
the failure category (invalid input or parse error), and `code` the exact cause. Error transports decide which custom
fields they preserve, so serialize an explicit error envelope when these fields must cross a process or realm boundary.

```ts
import { isKnotkitError, isParseError } from 'knotkit/errors'
import { deserializeSnapshotSet } from 'knotkit/snapshot-set/wire'
import { stringCodec } from 'knotkit/wire'

const payload = new Uint8Array() // Empty payload triggers a parse error.
try {
  deserializeSnapshotSet(payload, { codec: stringCodec })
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

## License

`knotkit/errors` is available under the [MIT License](../LICENSE).

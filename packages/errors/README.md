# `@knotkit/errors`

`@knotkit/errors` provides the base error classes every other `@knotkit/*` package throws from. It exists so a caller can catch a knotkit error without knowing which package raised it, then narrow to the exact cause with a package-scoped `code`.

## Install

```bash
pnpm add @knotkit/errors
```

Published packages that throw knotkit errors declare this as a dependency; you only need it directly to reference the base classes in a `catch` clause.

## Use

Every knotkit error extends `KnotkitError`, which extends `Error`. `_tag` discriminates by failure category and survives serialization, realms, and duplicate bundle copies the way `instanceof` does not. `code` is a machine-readable identifier scoped to the throwing package.

```ts
import { InvalidInputError, ParseError } from '@knotkit/errors'
import { deserialize } from '@knotkit/set'

try {
  deserialize(payload)
} catch (error) {
  if (error instanceof ParseError) {
    // error.code narrows to that package's own ErrorCode union
    console.error(error._tag, error.code, error.message)
  } else if (error instanceof InvalidInputError) {
    console.error(error._tag, error.code, error.message)
  } else {
    throw error
  }
}
```

## API

| Export                    | Description                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `KnotkitError`            | Abstract base of every knotkit error. Declares `_tag` and `code`.                         |
| `InvalidInputError<Code>` | Abstract base for a caller passing an argument or object that violates a public contract. |
| `ParseError<Code>`        | Abstract base for decoding a serialized payload that is malformed or fails validation.    |

Both category classes are abstract and generic over `Code`, a package's own closed union of string-literal error codes. A package that throws knotkit errors extends one of them per category it needs — for example `@knotkit/set` exports `SnapshotSetParseError extends ParseError<SetErrorCode>` — fixing `Code` and giving `.name` a package-specific value. Consult the throwing package's own documentation for its `ErrorCode` union and the codes it can raise.

## License

`@knotkit/errors` is available under the [MIT License](./LICENSE).

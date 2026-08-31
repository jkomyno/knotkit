# `@knotkit/wire`

`@knotkit/wire` encodes bounded binary envelopes and element codecs for Knotkit structures. Structure packages use it to
validate hostile bytes before materializing state; applications normally use those structure packages directly.

## Install

```bash
bun add @knotkit/wire
```

## API

The package exports `WIRE_FAILURE_REASONS`, the closed reason vocabulary that a structure package maps to its own
package-scoped `ParseError` codes. It also exports `WireInvalidInputError` for invalid wire-package arguments.

## License

[MIT](./LICENSE)

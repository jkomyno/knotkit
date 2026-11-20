---
name: knotkit-select
description:
  Choose the right knotkit module, factory, and layout for a task, and write the call correctly the first time. Use when
  picking a data structure or a sampling utility, when a task mentions heaps, priority queues, union-find, disjoint
  sets, tries, longest-prefix routing, snapshots of a set, Bloom filters, HyperLogLog, Count-Min Sketch, MinHash,
  reservoir or weighted sampling, shuffles, seeded randomness, deterministic hashing, evolutionary search, Poisson CDF,
  beta quantile, chi-square p-value, or Stirling numbers, and when a Knotkit call throws or a layout choice needs
  justifying. Do not use for changing Knotkit itself.
---

# Selecting a Knotkit module

Knotkit ships one package with no dependencies. Import a module by its public subpath, `knotkit/<name>`.

1. **A capability is a factory.** Call the module's `camelCase` factory to create a structure.
2. **A variant is a `kind`.** Interchangeable layouts carry a serializable kebab-case `kind`. Dispatch on `kind`, never
   on `instanceof`.
3. **A failure is a code.** Throws are `KnotkitError` subclasses with `moduleName`, `_tag`, and a `code` from a closed
   exported list.
4. **Nondeterminism is injected.** Randomness, hashing, ordering, and time are parameters. Nothing seeds itself or reads
   the system clock.
5. **A claim has an address.** Performance statements resolve to a named benchmark case.

## Workflow

1. **Find the installed reference.** From the workspace that will import Knotkit, run
   `node -p "require.resolve('knotkit/capabilities.json')"` to locate the index that ships with that version. The index
   usually lives at `node_modules/knotkit/capabilities.json`. The fields below describe `schemaVersion` `1`. If the
   installed index is missing or has a different schema version, use the installed package's module READMEs and exported
   TypeScript declarations for the following steps.
2. **Route.** Search the installed index for the task in `solves`, then read the matching records and follow any
   applicable `notFor` entries. Before installation, search [the preinstall routing guide](references/routing.md) and
   read the matching sections to choose a module. Use the installed reference to verify API details before writing a
   call.
3. **Choose a layout.** Evaluate `kinds[].chooseWhen` against the caller's sizes, operation mix, and memory ceiling. Ask
   for any missing fact that would change the choice. Use `factories` and the installed declaration to write the call.
   Supply the ordering, randomness, or hash named in `injects`. Record the seed when results must be replayable.
4. **Choose a persistence format if needed.** Check `serialization` for the module's formats, entrypoint, and functions.
   Read the module README for guarantees about canonical bytes and requirements for codecs or ordering.
5. **Handle failures.** Use the error codes from the installed record, matched structurally.

## Rules that prevent the common mistakes

- **Do not reach for a sketch to avoid a `Map` you can afford.** Sketches trade exactness for bounded memory. State the
  memory ceiling that justifies the trade, or use the exact structure.
- **Supply randomness explicitly.** Pass a seeded source when the caller must reproduce the result.
- **Match the sampler to the generator's draw width.** `uniformInt` for 32-bit sources, `uniformInt64` for 64-bit ones.
- **Merge only compatible sketches.** Check the installed module README for the identity requirements.
- **Treat every serialized payload as untrusted.** Use the owning module's deserializer and handle its parse errors.
- **`size === 0` is the emptiness test.** No Knotkit container ships `isEmpty`.
- **Never reach into `knotkit/build` or a module's sources.** Import the module's subpath; there is no root `knotkit`
  entrypoint.

## Handling failures

```ts
import { isParseError } from 'knotkit/errors'

try {
  // …
} catch (error) {
  if (isParseError(error)) {
    // error.code is one of the owning package's *_PARSE_ERROR_CODES
    // error.moduleName identifies which package rejected the payload
  }
}
```

Match through the structural guards `isKnotkitError`, `isInvalidInputError`, and `isParseError`, then on `moduleName`
and `code`. Class identity does not survive serialization, realms, or duplicate bundle copies, which is why every error
carries those fields and why the guards check shape instead of `instanceof`.

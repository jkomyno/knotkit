# bun test patterns

Import every runner function from `bun:test`: `describe`, `it`, `test`, `expect`, `expectTypeOf`, hooks, `mock`,
`spyOn`, and `vi`. Run a package's suites with `bun test --conditions=@knotkit/source <path>`, so imports resolve to
source.

## Assertions and boundaries

- Assert returned values, thrown errors, emitted messages, persisted state, or public type contracts.
- Prefer an integration assertion when behavior crosses a package boundary.
- Mock controllable external boundaries. Do not mock an internal helper only to assert that it was called.
- Await `resolves`, `rejects`, and all asynchronous work triggered by the scenario.
- Keep assertions unconditional so a branch cannot silently skip part of the scenario.
- Matchers are typed by the received value: `expect(probability).toBe(0)` fails to compile when `probability` is a
  branded type. Write `toBe<unknown>(0)` when the expected value is deliberately of a wider type.
- `expectTypeOf` checks types at compile time only. Its runtime object does not chain `.parameter(n)`; write
  `expectTypeOf<Parameters<typeof fn>[n]>()` instead.

## Isolation

- Keep fixtures local unless several files share the same stable setup.
- Restore spies, globals, environment variables, temporary files, and other mutable state. `bun:test` has no
  `vi.stubGlobal`: replace a global with `replaceGlobal(name, value)` from `knotkit/testing` and call the function it
  returns in `afterEach` or `finally`, and remove a `mkdtempSync` directory in the same `finally`.
- Advance time through the injected clock, not through fake timers. Knotkit source never reads the system clock, so a
  scripted clock drives the seam a caller uses: `scriptedClock(initialReading)` from `knotkit/testing` returns `clock`,
  `advance`, and `set` over a reading the test owns, and `packages/rate-limit/src/internal/clamped-clock.ts` wraps it
  the way a package does when it must hold a high-water reading across a backward step. `jest.useFakeTimers` exists
  under `bun:test` and is the right tool only when the code under test reads a global clock, which no package here does.
  Never wait for wall-clock time.
- To load a second copy of a module, bundle it with `Bun.build` and import the output; a fresh import of the same path
  returns the cached module.
- Prefer dependency injection or `spyOn` over `mock.module`.

## Test shape

- Use `it.each` or `describe.each` when several inputs prove one invariant.
- Use separate tests when failures have different meanings.
- Prefer focused assertions over broad snapshots. Review an intentional snapshot update as a contract change.
- Keep regression tests small and explicit.

## Benchmarks

- Register benchmarks with `const benchmark = benchmarkTest(test)` from `knotkit/testing`, then
  `benchmark(title, async ({ bench, meta }) => { await bench.compare(bench(name, body), options) })`.
- Build inputs outside the timed body. Use the task's `beforeEach` option for state a destructive body consumes.
- Write each body's result into a `benchmarkSink()` so the optimizer keeps the work.
- Keep a workload's input reproducible: build draws from `scriptedRandomSource` and traffic from `arrivalSchedules`,
  never from `Math.random`.
- `.bench.ts` files are not discovered by default; pass them as `./` paths, as the `bench` scripts do.

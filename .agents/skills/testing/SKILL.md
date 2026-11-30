---
name: testing
description:
  Select, write, debug, and review Knotkit tests and benchmarks with bun test. Use for unit or integration tests,
  regressions, async behavior, fixtures, mocks, test failures, coverage decisions, or benchmark suites. Do not add tests
  for unchanged behavior, trivial wiring, generated output, or implementation details.
---

# Testing

Use the smallest test that proves the changed contract, then widen verification in proportion to risk.

Read the relevant reference before editing:

- `references/bun-test-basics.md` for assertions, mocks, spies, async tests, typed matchers, and test isolation.
- `references/troubleshooting.md` for hanging, flaky, polluted, or implementation-coupled tests.

## Workflow

1. Inspect the owning package's `test` and `bench` scripts; problem deadlines live in `scripts/problem-test-preload.ts`.
2. Put pure behavior in `__tests__/unit` and package or adapter boundaries in `__tests__/integration`.
3. Assert public behavior and invariants. Control clocks, randomness, networks, persistence, globals, and process state.
4. Add tests only for changed behavior, bug regressions, or previously untested public contracts.
5. Run the focused file or package first. Use the root verification set for shared or public changes.

Name tests so an agent can find them by grepping an export: the file mirrors the module (`<module>.test.ts`,
`<module>.props.test.ts`), `describe` takes the exported name verbatim, `it` states the behavior in the third person,
and a benchmark test reads `name (axis = value, axis = value)`. A regression test names the defect it fixed.

Sweep a package's layouts by iterating its `__*_LAYOUTS` table rather than listing factories, so a new layout is covered
the moment it is added. `knotkit/testing` exports that sweep (`layoutRows`), the captured-error probe (`captureError`),
the JSON round trip (`throughJson`), a draw-counting random source (`scriptedRandomSource`), an advanceable clock
(`scriptedClock`), a synthetic traffic corpus (`arrivalSchedules`), the global replacement (`replaceGlobal`), the
benchmark sink, and the benchmark registrar (`benchmarkTest(test)`): use them instead of copying a fourth version into
the package under test.

For a module with a binary format, sweep `wireConformanceRows` against its decoder, so every `knotkit/wire` failure
reason is asserted with the module's own parse error, and change an artifact's header or sections with `editArtifact`.
Do not compute an offset from the envelope layout: the test then fails for geometry instead of the reason it names.

Use seeded randomness and report the seed on failure. Treat benchmarks as performance evidence, not correctness tests.
`knotkit/errors` and `knotkit/testing` ship no benchmark suite, because neither sits on a caller's timed path; their
capability records carry `"bench": null`. Every other module runs its own suite with
`bun test --conditions=@knotkit/source --rerun-each=4 ./__tests__/bench/*.bench.ts` from `packages/<name>`, because the
workspace `bench` script sweeps all of them and cannot scope one module.

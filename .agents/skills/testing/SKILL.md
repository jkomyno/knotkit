---
name: testing
description:
  Select, write, debug, and review Knotkit tests with Vitest. Use for unit or integration tests, regressions, async
  behavior, fixtures, mocks, test failures, coverage decisions, or Vitest configuration. Do not add tests for unchanged
  behavior, trivial wiring, generated output, or implementation details.
---

# Testing

Use the smallest test that proves the changed contract, then widen verification in proportion to risk.

Read the relevant reference before editing:

- `references/vitest-basics.md` for assertions, fixtures, spies, async tests, and test isolation.
- `references/troubleshooting.md` for hanging, flaky, polluted, or implementation-coupled tests.

## Workflow

1. Inspect the owning package's scripts and `vitest.config.ts`.
2. Put pure behavior in `__tests__/unit` and package or adapter boundaries in `__tests__/integration`.
3. Assert public behavior and invariants. Control clocks, randomness, networks, persistence, globals, and process state.
4. Add tests only for changed behavior, bug regressions, or previously untested public contracts.
5. Run the focused file or package first. Use the root verification set for shared or public changes.

Use seeded randomness and report the seed on failure. Treat benchmarks as performance evidence, not correctness tests.

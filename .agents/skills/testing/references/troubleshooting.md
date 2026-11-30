# Test troubleshooting

Classify a failure before changing the test or product:

- Fix the product when the test proves public behavior, an invariant, or a real regression.
- Update the assertion or fixture when the contract changed intentionally.
- Raise or remove the test when it checks internal calls, framework behavior, or behavior already covered at a stronger
  boundary.

Check common causes before weakening an assertion:

- A `mock.module` call misses because the module was imported before it ran.
- A test leaks modules, stores, files, globals, environment variables, or timers.
- A hanging test owns an unresolved promise, open handle, server, timer, or callback.
- Ordering is flaky because fixtures share mutable state.
- Integration traffic escaped because the wrong suite ran, or a boundary mock sat outside the path it was meant to
  cover.
- A broad snapshot changes with unrelated details.

After repeated failed fixes, decide whether the cause is a product bug, stale assertion, incorrect fixture, or
implementation coupling.

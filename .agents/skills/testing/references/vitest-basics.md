# Vitest patterns

## Assertions and boundaries

- Assert returned values, thrown errors, emitted messages, persisted state, or public type contracts.
- Prefer an integration assertion when behavior crosses a package boundary.
- Mock controllable external boundaries. Do not mock an internal helper only to assert that it was called.
- Await `resolves`, `rejects`, and all asynchronous work triggered by the scenario.
- Keep assertions unconditional so a branch cannot silently skip part of the scenario.

## Isolation

- Keep fixtures local unless several files share the same stable setup.
- Restore spies, fake timers, globals, environment variables, temporary files, and other mutable state.
- Use fake timers for delays and scheduling. Never wait for wall-clock time.
- Use `vi.resetModules()` and re-import only when module state requires isolation.
- Prefer dependency injection or `vi.spyOn` over broad module mocks.

## Test shape

- Use parameterized tests when several inputs prove one invariant.
- Use separate tests when failures have different meanings.
- Prefer focused assertions over broad snapshots. Review an intentional snapshot update as a contract change.
- Keep regression tests small and explicit.

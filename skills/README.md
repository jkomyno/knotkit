# Distributable skills

Skills in this directory are written for agents working in **other** repositories that want to use `@knotkit/*`. They
are harness-neutral: `name` and `description` frontmatter only, no harness-specific fields, and no placeholder
substitution.

`.agents/skills/` is the opposite audience. Those skills serve agents changing Knotkit itself, and they carry this
repository's internal conventions, which third parties should not inherit.

| Skill                                | Answers                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| [`knotkit-select`](./knotkit-select) | Which Knotkit module, factory, and layout fit this problem? |

Planned, per
[`docs/plans/2026-08-31-1520-feat-agent-interface-layer-plan.md`](../docs/plans/2026-08-31-1520-feat-agent-interface-layer-plan.md):
`knotkit-reproduce` for seeded, replayable results, and `knotkit-integrate` for wiring Knotkit into a foreign codebase.

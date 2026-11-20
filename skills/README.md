# Distributable skills

Skills in this directory are written for agents working in **other** repositories that want to use `knotkit`. They are
harness-neutral: `name` and `description` frontmatter only, no harness-specific fields, and no placeholder substitution.

`.agents/skills/` is the opposite audience. Those skills serve agents changing Knotkit itself, and they carry this
repository's internal conventions, which third parties should not inherit.

| Skill                                | Answers                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| [`knotkit-select`](./knotkit-select) | Which Knotkit module, factory, and layout fit this problem? |

`knotkit-select` reads the capability index shipped with the installed Knotkit version for API details. Its preinstall
routing guide is generated from the same records by `bun --bun run capabilities:build`.

Planned: `knotkit-reproduce` for seeded, replayable results, and `knotkit-integrate` for wiring Knotkit into a foreign
codebase.

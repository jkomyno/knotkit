# Changesets

This directory holds pending [Changesets](https://github.com/changesets/changesets) entries. Each file records the
packages a change affects, the version bump it needs, and the changelog summary.

Run `bun --bun run changeset` at the repository root to add one. [`RELEASING.md`](../RELEASING.md) documents when a
changeset is required and how the recorded entries become published versions.

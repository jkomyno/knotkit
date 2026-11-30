import { spawnSync } from 'node:child_process'

// Keep source links immutable across docs-only commits so unchanged API pages have identical bytes.
export const sourceRevision = spawnSync(
  'git',
  ['log', '-1', '--format=%H', '--', ':(top,glob)packages/*/src/**', ':(top)packages/package.json'],
  { encoding: 'utf8' },
).stdout?.trim()

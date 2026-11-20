#!/usr/bin/env bun
/**
 * Prove each `oxlint-plugins/knotkit-vocabulary.mjs` rule still fires.
 *
 * A lint rule that silently stops matching is worse than no rule: the tree
 * keeps passing CI while the vocabulary it documents erodes. The fixtures under
 * `oxlint-plugins/__fixtures__` carry deliberate violations, the main
 * `.oxlintrc.jsonc` ignores that directory, and this script lints it against the
 * fixture config and compares the reports with the expectation below.
 *
 * The expectation counts violations per rule per file rather than checking that
 * a rule fired somewhere. A fixture with three violations of one rule is how a
 * second code path — a frozen list, an indirect constant, a `throw` without
 * `new` — is kept from silently dropping out while the other path keeps the
 * rule green.
 */

import { $ } from 'bun'

const repositoryRoot = Bun.fileURLToPath(new URL('..', import.meta.url)).replace(/\/+$/, '')

/** Fixture file -> rule -> how many violations that rule must report for it. */
const EXPECTED = {
  'scalar-constructor.ts': { 'scalar-constructor': 1 },
  'kind-spelling.ts': { 'kind-spelling': 12 },
  'kind-array.ts': { 'kind-spelling': 1 },
  'indirect-kinds.ts': { 'kind-spelling': 2 },
  'graph-kinds.ts': { 'kind-spelling': 4 },
  'distance-kinds.ts': { 'kind-spelling': 4 },
  'banned-member.ts': { 'banned-member': 17 },
  'bare-error.ts': { 'no-bare-error': 2 },
  'package-name.ts': { 'package-error-name': 2 },
  'error-code.ts': { 'error-code-spelling': 1 },
  'indirect-error-codes.ts': { 'error-code-spelling': 1 },
  'index.ts': { 'wire-entrypoint': 5 },
  'serialization.ts': { 'parse-unknown': 3, 'no-bare-error': 1, 'parser-boundary': 1 },
  'parser-outside-wire.ts': { 'parser-boundary': 2 },
}

const lint =
  await $`node_modules/.bin/oxlint --format=github -c oxlint-plugins/fixtures.oxlintrc.json oxlint-plugins/__fixtures__`
    .cwd(repositoryRoot)
    .quiet()
    .nothrow()

const output = `${lint.stdout.toString()}${lint.stderr.toString()}`
const reported = new Map()

for (const line of output.split('\n')) {
  const match = /^::error file=[^,]*,.*title=knotkit\(([a-z-]+)\).*$/.exec(line.trim())
  const fileMatch = /^::error file=[^/]*(?:\/[^/]*)*?\/([\w.-]+\.ts),/.exec(line.trim())

  if (match === null || fileMatch === null) {
    continue
  }

  const [, rule] = match
  const [, file] = fileMatch
  const counts = reported.get(file) ?? {}

  counts[rule] = (counts[rule] ?? 0) + 1
  reported.set(file, counts)
}

const failures = []

if (lint.exitCode === 0) {
  failures.push('the fixtures linted clean, so at least one rule stopped matching')
}

const files = new Set([...Object.keys(EXPECTED), ...reported.keys()])

for (const file of files) {
  const expected = EXPECTED[file]

  if (expected === undefined) {
    failures.push(`${file} reported ${JSON.stringify(reported.get(file))} but no expectation mentions that fixture`)
    continue
  }

  const actual = reported.get(file) ?? {}
  const rules = new Set([...Object.keys(expected), ...Object.keys(actual)])

  for (const rule of rules) {
    if ((actual[rule] ?? 0) !== (expected[rule] ?? 0)) {
      failures.push(`${file}: ${rule} reported ${actual[rule] ?? 0} time(s), expected ${expected[rule] ?? 0}`)
    }
  }
}

if (failures.length > 0) {
  console.error(`Vocabulary rules failed ${failures.length} check(s):\n`)

  for (const message of failures) {
    console.error(`  - ${message}`)
  }

  process.exit(1)
}

const violations = Object.values(EXPECTED).reduce(
  (total, rules) => total + Object.values(rules).reduce((sum, count) => sum + count, 0),
  0,
)

console.info(`Vocabulary rules verified: ${violations} violations across ${Object.keys(EXPECTED).length} fixtures.`)

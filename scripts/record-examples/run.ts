/**
 * Execute every capability record's factory examples and compare each result
 * with the value the record claims.
 *
 * A record's `factories[].example` is the one part of tier 1 a caller can run:
 * `{ file, expected }`, where `file` is a module under the package's own
 * `__tests__/examples/` whose default export takes no arguments, and
 * `expected` is the JSON value that call returns. `check:capabilities` proves
 * the file exists; this script proves the claim. It imports each file, calls
 * the default export twice, requires the two results to agree (an example is
 * deterministic or it is not an example), and deep-equals the first against
 * `expected`.
 *
 * Coverage is a ratchet. Every factory of a module in `REQUIRED_MODULES` must
 * carry an example or an `EXEMPT` entry naming why it cannot; other modules may
 * be partial until they join the list. A stale exemption, one naming a factory
 * that has an example or that no record describes, fails the run, so the list
 * cannot outlive the reason it records.
 *
 * Usage: `bun run check:record-examples` (runs with the `@knotkit/source` condition).
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** Modules whose every factory must have an example. Grow this list; never shrink it. */
const REQUIRED_MODULES: readonly string[] = Object.freeze([
  'bitset',
  'cache',
  'deque',
  'disjoint-set',
  'frequency-table',
  'graph',
  'heap',
  'interval-index',
  'key-encoding',
  'ordered-map',
  'rate-limit',
  'scalar-sketch',
  'sorted-block',
  'sorted-merge',
  'static-filter',
  'trie',
])

/**
 * `knotkit/<name>:<factory>` to the reason that factory has no deterministic
 * example. Empty is the goal; an entry is a debt with its reason attached.
 */
const EXEMPT: Readonly<Record<string, string>> = Object.freeze({})

interface FactoryExample {
  readonly file: string
  readonly expected: unknown
}

interface RecordFactory {
  readonly name: string
  readonly example?: FactoryExample
}

interface CapabilityRecord {
  readonly module: string
  readonly factories: readonly RecordFactory[]
}

const repositoryRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))))
const packagesRoot = join(repositoryRoot, 'packages')

/** Render a thrown value as one line a failure report can carry. */
function describeError(error: unknown): string {
  if (error instanceof assert.AssertionError) {
    return error.message
  }

  if (error instanceof Error) {
    return `${error.name}: ${error.message}`
  }

  return String(error)
}

/** Import an example module and return its default export, failing loudly when it has none. */
async function loadExample(path: string): Promise<() => unknown> {
  const loaded: { readonly default?: unknown } = await import(pathToFileURL(path).href)
  const run = loaded.default

  if (typeof run !== 'function') {
    throw new TypeError('the module has no default-exported function')
  }

  return () => run()
}

const failures: string[] = []
const exemptionsUsed = new Set<string>()
const describedFactories = new Set<string>()
let totalFactories = 0
let withExample = 0
let fullyCovered = 0
let records = 0

const recordPaths = [...new Bun.Glob('*/knotkit.capability.json').scanSync({ cwd: packagesRoot })].toSorted()

for (const recordPath of recordPaths) {
  const directory = recordPath.split('/')[0] ?? ''
  const record: CapabilityRecord = JSON.parse(readFileSync(join(packagesRoot, recordPath), 'utf8'))
  const required = REQUIRED_MODULES.includes(directory)

  let covered = 0

  records += 1

  for (const factory of record.factories) {
    const key = `${record.module}:${factory.name}`
    const example = factory.example

    totalFactories += 1
    describedFactories.add(key)

    if (example === undefined) {
      if (Object.hasOwn(EXEMPT, key)) {
        exemptionsUsed.add(key)
        covered += 1
      } else if (required) {
        failures.push(`${key}: no example, and ${record.module} is in REQUIRED_MODULES`)
      }

      continue
    }

    if (Object.hasOwn(EXEMPT, key)) {
      failures.push(`${key}: has an example, so its EXEMPT entry is stale`)
    }

    const label = `${key} (packages/${directory}/${example.file})`

    try {
      const run = await loadExample(join(packagesRoot, directory, example.file))
      const actual = await run()

      assert.deepStrictEqual(
        await run(),
        actual,
        'two calls returned different values; an example must be deterministic',
      )
      assert.deepStrictEqual(actual, example.expected)
      withExample += 1
      covered += 1
    } catch (error) {
      failures.push(`${label}: ${describeError(error)}`)
    }
  }

  if (covered === record.factories.length) {
    fullyCovered += 1
  }
}

for (const key of Object.keys(EXEMPT)) {
  if (!describedFactories.has(key)) {
    failures.push(`${key}: EXEMPT names a factory no record describes`)
  }
}

for (const directory of REQUIRED_MODULES) {
  if (!recordPaths.includes(`${directory}/knotkit.capability.json`)) {
    failures.push(`REQUIRED_MODULES names ${directory}, which has no capability record`)
  }
}

const coverage =
  `${String(withExample)}/${String(totalFactories)} factories, ` +
  `${String(fullyCovered)}/${String(records)} modules fully covered, ` +
  `${String(exemptionsUsed.size)} exempt`

if (failures.length > 0) {
  console.error(`Record examples failed ${String(failures.length)} check(s):\n`)

  for (const failure of failures) {
    console.error(`  - ${failure}`)
  }

  console.error(`\n${coverage}`)
  process.exit(1)
}

console.log(`Record examples verified: ${coverage}`)

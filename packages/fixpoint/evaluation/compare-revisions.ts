import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { cpus } from 'node:os'
import { join } from 'node:path'
import {
  type Equation,
  type FixpointOptions,
  type FixpointResult,
  type FixpointStep,
  solveLeastFixpoint as current,
} from 'knotkit/fixpoint'
import { benchmarkSink } from 'knotkit/testing'

const revision = process.argv[2]

if (revision === undefined) {
  throw new Error('Pass the baseline git revision as the first argument')
}

if (import.meta.resolve('knotkit/fixpoint') !== import.meta.resolve('../src/index.ts')) {
  throw new Error('Run with --conditions=@knotkit/source to measure the current solver source')
}

const repository = import.meta.dir + '/../../..'
const baselineRevision = git(['rev-parse', '--verify', '--end-of-options', revision + '^{commit}']).trim()
const solverPath = 'packages/fixpoint/src/solve-least-fixpoint.ts'
const baselineSource = git(['show', baselineRevision + ':' + solverPath])
const scratch = join(repository, '.notes')
await mkdir(scratch, { recursive: true })

const baselineDirectory = await mkdtemp(join(scratch, 'fixpoint-baseline-'))
let baseline: typeof current

try {
  await Bun.write(join(baselineDirectory, 'solve-least-fixpoint.ts'), baselineSource)
  await Bun.write(
    join(baselineDirectory, 'errors.ts'),
    git(['show', baselineRevision + ':packages/fixpoint/src/errors.ts']),
  )

  const baselineModule: { solveLeastFixpoint: typeof current } = await import(
    join(baselineDirectory, 'solve-least-fixpoint.ts')
  )

  baseline = baselineModule.solveLeastFixpoint
} finally {
  await rm(baselineDirectory, { recursive: true })
}

function git(args: readonly string[]): string {
  const result = Bun.spawnSync(['git', ...args], { cwd: repository })

  if (result.exitCode !== 0) {
    throw new Error(result.stderr.toString().trim())
  }

  return result.stdout.toString()
}

const candidate = process.argv.includes('--aa') ? baseline : current
const mode = process.argv.includes('--aa') ? 'aa' : 'comparison'
const roundCount = process.argv.includes('--quick') ? 9 : 21
const calls = process.argv.includes('--quick') ? 160 : 400

function chain(size: number): FixpointOptions<number, boolean> {
  return {
    roots: [0],
    equations: Array.from({ length: size }, (_, id): Equation<number, boolean> => ({
      id,
      dependencies: id + 1 < size ? [id + 1] : [],
      evaluate: id + 1 < size ? (read) => read(id + 1) : () => true,
    })),
    bottom: false,
    lessThanOrEqual: (left, right) => !left || right,
    maxEvaluations: size * 2,
  }
}

function schema(size: number): FixpointOptions<string, boolean> {
  const ids = Array.from({ length: size }, (_, i) => '$defs/schema-' + i)

  return {
    roots: [ids[0]],
    equations: ids.map((id, index): Equation<string, boolean> => {
      const left = ids[(index + 1) % size]
      const right = ids[(index + 3) % size]

      return {
        id,
        dependencies: [left, right],
        evaluate: (read) =>
          index === size - 1 || (index % 4 === 0 ? read(left) && read(right) : read(left) || read(right)),
      }
    }),
    bottom: false,
    lessThanOrEqual: (left, right) => !left || right,
    maxEvaluations: size * 6,
  }
}

function liveness(size: number): FixpointOptions<number, number> {
  return {
    roots: Array.from({ length: size }, (_, i) => size - i - 1),
    equations: Array.from({ length: size }, (_, id): Equation<number, number> => {
      const next = (id + 1) % size
      const back = Math.max(0, id - 15)
      const dependencies = id % 16 === 15 ? [next, back] : [next]
      const uses = id % 7 === 0 ? 1 << (id % 12) : 0
      const definitions = id % 5 === 0 ? 1 << (id % 12) : 0

      return {
        id,
        dependencies,
        evaluate: (read) => {
          let out = 0

          for (const dep of dependencies) {
            out |= read(dep)
          }

          return uses | (out & ~definitions)
        },
      }
    }),
    bottom: 0,
    lessThanOrEqual: (left, right) => (left & right) === left,
    maxEvaluations: size * 24,
  }
}

function wide(size: number, fanout: number): FixpointOptions<string, boolean> {
  const options = schema(size)

  return {
    ...options,
    equations: options.equations.map(({ id }, i): Equation<string, boolean> => {
      const dependencies = Array.from({ length: fanout }, (_, offset) => options.equations[(i + offset + 1) % size].id)

      return { id, dependencies, evaluate: (read) => i % 11 === 0 || dependencies.some(read) }
    }),
  }
}

const sink = benchmarkSink()

function median(values: number[]): number {
  return values.toSorted((x, y) => x - y)[values.length >> 1]
}

function orderedFacts<Id extends string | number, Fact>(result: FixpointResult<Id, Fact>): [Id, Fact][] {
  assert.equal(result.status, 'converged')

  return [...result.facts]
}

function compare<Id extends string | number, Fact>(name: string, options: FixpointOptions<Id, Fact>) {
  const aTrace: FixpointStep<Id>[] = []
  const bTrace: FixpointStep<Id>[] = []
  const a = baseline({ ...options, trace: aTrace })
  const b = candidate({ ...options, trace: bTrace })

  assert.deepEqual(aTrace, bTrace, name + ' trace')
  const expected = orderedFacts(a)

  for (const result of [b, baseline(options), candidate(options)]) {
    assert.equal(result.evaluations, a.evaluations, name + ' evaluation count')
    assert.deepEqual(orderedFacts(result), expected, name + ' facts in iteration order')
  }

  function block(solve: typeof current, count: number): number {
    const start = performance.now()

    for (let i = 0; i < count; i++) {
      const result = solve(options)

      sink[0] = result.evaluations + (result.status === 'converged' ? result.facts.size : 0)
    }

    return (performance.now() - start) / count
  }

  block(baseline, 600)
  block(candidate, 600)
  const pairs: [number, number][] = []

  for (let round = 0; round < roundCount; round++) {
    if (round % 2 === 0) {
      pairs.push([block(baseline, calls), block(candidate, calls)])
    } else {
      const next = block(candidate, calls)

      pairs.push([block(baseline, calls), next])
    }
  }

  return {
    name,
    evaluations: a.evaluations,
    baselineMs: median(pairs.map(([old]) => old)),
    candidateMs: median(pairs.map(([, next]) => next)),
    pairedSpeedup: median(pairs.map(([old, next]) => old / next)),
    pairs,
  }
}

const cases = [
  compare('384-equation chain', chain(384)),
  compare('384-definition cyclic schema', schema(384)),
  compare('256-block loop liveness', liveness(256)),
  compare('128 definitions with 24 readers each', wide(128, 24)),
  compare('128 definitions with 48 readers each', wide(128, 48)),
  compare('8-definition schema', schema(8)),
]
const sourceHash = new Bun.CryptoHasher('sha256')
  .update(mode === 'aa' ? baselineSource : await Bun.file(join(repository, solverPath)).bytes())
  .digest('hex')

console.log(
  JSON.stringify(
    {
      mode,
      bun: Bun.version,
      os: process.platform,
      arch: process.arch,
      cpu: cpus()[0]?.model,
      baseline: baselineRevision,
      sourceHash,
      calls,
      roundCount,
      checksum: sink[0],
      cases,
    },
    null,
    2,
  ),
)

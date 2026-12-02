import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { check, formatValue } from 'tla-ts'
import manifest from '../packages/package.json' with { type: 'json' }
import { moduleDirectories } from '../scripts/package-modules.ts'
import { asyncCacheLoads } from './async-cache.mjs'
import { budgetAllocation } from './budget-allocation.mjs'
import { policies } from './cache.mjs'
import { dijkstraTargets } from './dijkstra.mjs'
import { eGraphClosure } from './e-graph.mjs'
import { leastFixpoint } from './least-fixpoint.mjs'
import { intervalIndex } from './interval-index.mjs'
import { keyEncoding } from './key-encoding.mjs'
import { liveVariables } from './live-variables.mjs'
import { lsmCompaction } from './lsm-compaction.mjs'
import { nearestNeighbors } from './nearest-neighbors.mjs'
import { rateLimit } from './rate-limit.mjs'
import { sketches } from './sketches.mjs'
import { sortedBlock } from './sorted-block.mjs'
import { sortedMerge } from './sorted-merge.mjs'
import { staticFilter } from './static-filter.mjs'
import { stringDistances } from './string-distances.mjs'
import { structures } from './structures.mjs'

const plans = [
  ...structures,
  ...policies,
  asyncCacheLoads,
  ...sketches,
  ...rateLimit,
  ...nearestNeighbors,
  ...budgetAllocation,
  ...lsmCompaction,
  ...liveVariables,
  ...dijkstraTargets,
  ...keyEncoding,
  ...sortedBlock,
  ...intervalIndex,
  ...staticFilter,
  eGraphClosure,
  leastFixpoint,
  ...sortedMerge,
  stringDistances,
]
const modelText = (name) => readFile(new URL(`./models/${name}.tla`, import.meta.url), 'utf8')
const explorer = await modelText('Explore')

// Make the inventory fail closed when a package or a declared kind appears.
// Capability records include algorithms and support functions in "factories".
// Classify each explicitly so adding an untagged factory also needs review.
const otherFactories = {
  combinatorics: [
    'factorial',
    'logFactorial',
    'binomialCoefficient',
    'logBinomialCoefficient',
    'stirlingFirstKind',
    'stirlingFirstKindRow',
    'logStirlingFirstKind',
    'stirlingSecondKind',
    'stirlingSecondKindRow',
    'logStirlingSecondKind',
    'bellNumber',
    'logBellNumber',
    'nextCombination',
    'combinations',
    'nextPermutation',
    'nextTuple',
    'combinationCursor',
    'permutationCursor',
    'tupleCursor',
  ],
  distance: [
    'boundedDamerauLevenshtein',
    'boundedLevenshtein',
    'jaccardOverlap',
    'uncheckedEuclideanDistance2D',
    'uncheckedSquaredEuclideanDistance',
    'uncheckedSquaredEuclideanDistance2D',
    'weightedLevenshtein',
  ],
  distribution: [
    'sampleMean',
    'sampleVariance',
    'median',
    'sampleQuantile',
    'histogram',
    'covariance',
    'pearsonCorrelation',
  ],
  errors: ['safeString'],
  evolution: [
    'evolution',
    'tournamentSelection',
    'exponentialRankWeights',
    'exponentialRankLogWeights',
    'rankSelection',
    'orderCrossover',
    'swapMutation',
    'inversionMutation',
    'rotateLeftMutation',
    'rotateRightMutation',
  ],
  graph: [
    'breadthFirstSearch',
    'topologicalOrder',
    'connectedComponents',
    'floydWarshall',
    'transitiveClosure',
    'reaches',
    'path',
  ],
  hash: ['xxh64', 'hashFromIdentity'],
  // The encodeKeyTuple replays also decode, compare and invert every key they check.
  'key-encoding': ['commonPrefixLength', 'compareBytes', 'decodeKeyTuple', 'invertKeyBytes'],
  'hypothesis-test': [
    'chiSquaredGoodnessOfFitTest',
    'kolmogorovSmirnovTest',
    'twoSampleKolmogorovSmirnovTest',
    'binomialTest',
    'fisherExactTest',
    'oneSampleTTest',
    'twoSampleTTest',
    'welchTTest',
    'pairedTTest',
    'oneWayAnova',
    'mannWhitneyUTest',
    'wilcoxonSignedRankTest',
    'kruskalWallisTest',
  ],
  heap: ['makeOrder', 'reverseOrder', 'mapInputOrder'],
  prng: ['splitmix32', 'xoroshiro128StarStar', 'uniformInt', 'uniformInt64'],
  sampling: [
    'sampleIndices',
    'samplePair',
    'sampleConstrainedPair',
    'shuffled',
    'weightedChoice',
    'weightedSample',
    'weightedSampleFromLogWeights',
  ],
  testing: [
    'layoutRows',
    'captureError',
    'replaceGlobal',
    'throughJson',
    'scriptedRandomSource',
    'scriptedClock',
    'arrivalSchedules',
    'benchmarkSink',
    'benchmarkTest',
    'sha256Hex',
    'editArtifact',
    'wireConformanceRows',
  ],
  wire: [
    'artifactFormat',
    'serializeEnvelope',
    'deserializeEnvelope',
    'inspectEnvelope',
    'tamperEnvelope',
    'crc32',
    'chooseIntegerWidth',
    'integerWidthMaximum',
    'requireSection',
    'rejectSection',
    'stateBridge',
    'mapWireSerializationError',
  ],
}

// Distance rules and distribution values have no operation history. Numerical
// behavior is checked with properties, reference fixtures, and sampler-fit tests.
const statelessPackages = new Set(['distance', 'distribution'])

function checkInventory(records, models, utilities, stateless) {
  for (const [pkg, { kinds, factories }] of records) {
    const covered = models.filter((plan) => plan.pkg === pkg)
    const isStateless = stateless.has(pkg)

    assert.ok(covered.length || Object.hasOwn(utilities, pkg) || isStateless, `Classify new package ${pkg}`)

    const modeled = new Set(covered.flatMap((plan) => plan.kinds))

    if (!isStateless) {
      for (const { value } of kinds) {
        assert.ok(modeled.has(value), `Missing ${pkg}/${value}`)
      }
    }

    const enrolled = isStateless ? kinds.map(({ factory }) => factory) : covered.map((plan) => plan.factory)
    const classified = [...new Set(enrolled), ...(utilities[pkg] ?? [])].toSorted()
    const declared = factories.map((factory) => factory.name).toSorted()

    assert.deepEqual(classified, declared, `Factory inventory drift in ${pkg}`)
  }

  for (const pkg of stateless) {
    assert.ok(records.has(pkg), `Stateless package ${pkg} has no capability record`)
  }
}

function selfTest() {
  const kinds = [{ value: 'example', factory: 'exampleDistribution' }]
  const records = new Map([['example', { kinds, factories: [{ name: 'exampleDistribution' }] }]])
  const utilities = { example: [] }

  checkInventory(records, [], utilities, new Set(['example']))
  assert.throws(() => checkInventory(records, [], utilities, new Set()), /Missing example\/example/)
  assert.throws(
    () => checkInventory(records, [], utilities, new Set(['example', 'misplaced'])),
    /misplaced has no capability record/,
  )
}

selfTest()
const records = new Map()

for (const pkg of moduleDirectories(manifest)) {
  const record = new URL(`../packages/${pkg}/knotkit.capability.json`, import.meta.url)

  records.set(pkg, await Bun.file(record).json())
}

// A targeted run classifies only the requested packages; the complete run classifies all of them.
const requested = process.argv.slice(2)
const inventory = requested.length ? new Map([...records].filter(([pkg]) => requested.includes(pkg))) : records
const stateless = new Set([...statelessPackages].filter((pkg) => inventory.has(pkg)))
checkInventory(inventory, plans, otherFactories, stateless)

// Keep histories distinct even when a public observation hides internal state.
// JsonDeserialize reads these observations through tla-ts's virtual file API.
async function observations(plan) {
  const table = new Map()
  const errors = new Map()

  async function visit(history) {
    const path = JSON.stringify(history)

    try {
      const observation = JSON.stringify(await plan.replay(history))

      assert.ok(observation, 'Replay returned no observation')
      table.set(path, `[true,${observation}]`)
    } catch (cause) {
      errors.set(path, cause)
      table.set(path, '[false]')
    }

    if (history.length < plan.depth) {
      for (let op = 1; op <= plan.actions.length; op++) {
        await visit([...history, op])
      }
    }
  }

  await visit([])
  return { table, errors }
}

for (const pkg of requested) {
  assert.ok(
    plans.some((plan) => plan.pkg === pkg),
    `Unknown verification target ${pkg}`,
  )
}

const selected = plans.filter((plan) => !requested.length || requested.includes(plan.pkg))

for (const plan of selected) {
  const { pkg, kinds, model, depth, actions, constants = '' } = plan
  const label = [pkg, ...kinds, plan.scenario].filter(Boolean).join('/')
  const source = await modelText(model)
  const { table, errors } = await observations(plan)
  const checked = new Set()
  const result = await check({
    source: explorer,
    loadModule: (name) => (name === 'Spec' ? source.replace('MODULE ' + model, 'MODULE Spec') : undefined),
    config: `INIT Init NEXT Next INVARIANT Agreement CHECK_DEADLOCK FALSE
      CONSTANTS Operations = ${actions.length} Depth = ${depth} ${constants}`,
    readFile: (path) => {
      if (plan.samples && /^unit[0-3]$/.test(path)) {
        return JSON.stringify(plan.samples[Number(path.slice(4))])
      }

      assert.ok(table.has(path), `No execution for ${label} ${path}`)
      checked.add(path)
      return table.get(path)
    },
  })

  if (result.violation) {
    const last = result.violation.trace.at(-1).state
    const path = JSON.parse(formatValue(last.history).replace('<<', '[').replace('>>', ']'))
    const key = JSON.stringify(path)
    const calls = path.map((op) => actions[op - 1]).join(' → ') || '(initial state)'

    throw new Error(
      `${label} failed after ${calls}. Model state ${formatValue(last.model)}, observed ${table.get(key)}`,
      { cause: errors.get(key) },
    )
  }

  assert.equal(result.status, 'success', `${label} ${JSON.stringify(result.failure)}`)
  const count = (actions.length ** (depth + 1) - 1) / (actions.length - 1)

  assert.equal(result.distinctStates, count, label)
  assert.equal(checked.size, count, label)
  console.log(`${label} passed ${count} histories through depth ${depth}`)
}

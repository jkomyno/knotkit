import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { check, formatValue } from 'tla-ts'
import { budgetAllocation } from './budget-allocation.mjs'
import { policies } from './cache.mjs'
import { nearestNeighbors } from './nearest-neighbors.mjs'
import { sketches } from './sketches.mjs'
import { structures } from './structures.mjs'

const plans = [...structures, ...policies, ...sketches, ...nearestNeighbors, ...budgetAllocation]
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
  graph: ['breadthFirstSearch', 'dijkstra', 'topologicalOrder', 'connectedComponents', 'floydWarshall', 'path'],
  hash: ['xxh64', 'hashFromIdentity'],
  'hypothesis-test': [
    'chiSquaredGoodnessOfFitTest',
    'kolmogorovSmirnovTest',
    'twoSampleKolmogorovSmirnovTest',
    'binomialTest',
    'fisherExactTest',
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
  testing: ['layoutRows', 'captureError', 'throughJson', 'scriptedRandomSource', 'benchmarkSink'],
  wire: [
    'serializeEnvelope',
    'deserializeEnvelope',
    'crc32',
    'chooseIntegerWidth',
    'integerWidthMaximum',
    'requireSection',
    'rejectSection',
    'stateBridge',
    'mapWireSerializationError',
  ],
}

// Distribution values hold parameters but have no operation history. Their
// numerical behavior is checked against reference fixtures and sampler-fit tests.
const statelessKinds = {
  distribution: {
    poisson: 'poissonDistribution',
    binomial: 'binomialDistribution',
    geometric: 'geometricDistribution',
    hypergeometric: 'hypergeometricDistribution',
    normal: 'normalDistribution',
    'log-normal': 'logNormalDistribution',
    gamma: 'gammaDistribution',
    exponential: 'exponentialDistribution',
    'chi-squared': 'chiSquaredDistribution',
    beta: 'betaDistribution',
    uniform: 'uniformDistribution',
    'probability-table': 'probabilityTableDistribution',
    'custom-discrete': 'customDiscreteDistribution',
    'custom-continuous': 'customContinuousDistribution',
  },
}

function checkInventory(records, models, utilities, stateless) {
  for (const [pkg, { kinds, factories }] of records) {
    const covered = models.filter((plan) => plan.pkg === pkg)
    const kindFactories = Object.hasOwn(stateless, pkg) ? stateless[pkg] : {}
    assert.ok(
      covered.length || Object.hasOwn(utilities, pkg) || Object.hasOwn(stateless, pkg),
      `Classify new package ${pkg}`,
    )

    const modeled = new Set(covered.flatMap((plan) => plan.kinds))
    const unreportedStatelessKinds = new Set(Object.keys(kindFactories))
    for (const { value, factory } of kinds) {
      assert.ok(modeled.has(value) || unreportedStatelessKinds.delete(value), `Missing ${pkg}/${value}`)
      if (Object.hasOwn(kindFactories, value)) {
        assert.ok(!modeled.has(value), `Modeled kind is also stateless: ${pkg}/${value}`)
        assert.equal(kindFactories[value], factory, `Stateless factory drift for ${pkg}/${value}`)
      }
    }
    assert.deepEqual([...unreportedStatelessKinds], [], `Undeclared stateless kinds in ${pkg}`)

    const enrolled = new Set([...covered.map((plan) => plan.factory), ...Object.values(kindFactories)])
    const classified = [...enrolled, ...(utilities[pkg] ?? [])].toSorted()
    const declared = factories.map((factory) => factory.name).toSorted()
    assert.deepEqual(classified, declared, `Factory inventory drift in ${pkg}`)
  }

  for (const pkg of Object.keys(stateless)) {
    assert.ok(records.has(pkg), `Stateless kinds classified for unknown package ${pkg}`)
  }
}

function selfTest() {
  const kinds = [{ value: 'example', factory: 'exampleDistribution' }]
  const records = new Map([['example', { kinds, factories: [{ name: 'exampleDistribution' }] }]])
  const utilities = { example: [] }
  const example = { example: 'exampleDistribution' }

  checkInventory(records, [], utilities, { example })
  assert.throws(() => checkInventory(records, [], utilities, {}), /Missing example\/example/)
  assert.throws(
    () => checkInventory(records, [], utilities, { example: { ...example, stale: 'staleDistribution' } }),
    /Undeclared stateless kinds in example/,
  )
  assert.throws(() => checkInventory(records, [], utilities, { misplaced: example }), /Missing example\/example/)
  assert.throws(
    () => checkInventory(records, [], utilities, { example, misplaced: example }),
    /unknown package misplaced/,
  )
}

selfTest()
const records = new Map()
for (const pkg of await readdir(new URL('../packages/', import.meta.url))) {
  const record = new URL(`../packages/${pkg}/knotkit.capability.json`, import.meta.url)
  records.set(pkg, await Bun.file(record).json())
}
checkInventory(records, plans, otherFactories, statelessKinds)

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

const requested = process.argv.slice(2)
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

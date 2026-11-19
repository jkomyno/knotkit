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

for (const pkg of await readdir(new URL('../packages/', import.meta.url))) {
  const record = new URL(`../packages/${pkg}/knotkit.capability.json`, import.meta.url)
  const { kinds, factories } = await Bun.file(record).json()
  const covered = plans.filter((plan) => plan.pkg === pkg)
  assert.ok(covered.length || Object.hasOwn(otherFactories, pkg), `Classify new package ${pkg}`)

  for (const { value } of kinds) {
    assert.ok(
      covered.some((plan) => plan.kinds.includes(value)),
      `Missing ${pkg}/${value}`,
    )
  }

  const enrolled = new Set(covered.map((plan) => plan.factory))
  const classified = [...enrolled, ...(otherFactories[pkg] ?? [])].toSorted()
  const declared = factories.map((factory) => factory.name).toSorted()
  assert.deepEqual(classified, declared, `Factory inventory drift in ${pkg}`)
}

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

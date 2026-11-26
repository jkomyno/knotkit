import { Probability } from 'knotkit/distribution'
import { chiSquaredGoodnessOfFitTest } from 'knotkit/hypothesis-test'
import { type RandomSource, splitmix32 } from 'knotkit/prng'
import { sampleSpeculative } from '../../src/sampler'
import { type PrefixFixture, loadFixtures, sequenceKey } from '../support/fixtures'
import { enumerateSpeculativeLaw, targetSequenceLaw, toNumber } from '../support/rational-oracle'

const ALPHA = 0.01
const MINIMUM_EXPECTED_COUNT = 20
const SAMPLE_COUNT = 6_000
const DRAFT_LENGTH = 2
const SAMPLER_SEED = 0x5a17_1e09
const CONTROL_SEED = 0xb175_5032

function drawIndex(row: readonly number[], random: RandomSource): number {
  const uniform = random()

  let cumulative = 0

  for (const [index, probability] of row.entries()) {
    cumulative += probability

    if (uniform < cumulative) {
      return index
    }
  }

  throw new Error('The fixture row did not cover the uniform draw.')
}

function sampleWithTargetCorrection(model: PrefixFixture, random: RandomSource): readonly number[] {
  const { continuationLimit, draft, target, vocabulary } = model
  const prefix: number[] = []

  while (prefix.length < continuationLimit) {
    const proposals = Math.min(DRAFT_LENGTH, continuationLimit - prefix.length)

    for (let attempt = 0; attempt < proposals; attempt += 1) {
      const q = draft(prefix)
      const index = drawIndex(q, random)

      if (random() >= Math.min(1, target(prefix)[index] / q[index])) {
        break
      }

      prefix.push(vocabulary[index])
    }

    if (prefix.length < continuationLimit) {
      prefix.push(vocabulary[drawIndex(target(prefix), random)])
    }
  }

  return prefix
}

const [fixture] = loadFixtures()
const model = fixture.load()
const targetLaw = targetSequenceLaw(model)
const controlLaw = enumerateSpeculativeLaw(model, DRAFT_LENGTH, 'target')
const buckets = [...targetLaw]
const probabilities = buckets.map(([, mass]) => Probability.make(toNumber(mass)))
const minimumExpectedCount = SAMPLE_COUNT * Math.min(...probabilities)
const divergence = buckets.reduce((sum, [key], index) => {
  const nullProbability = probabilities[index]
  const controlMass = controlLaw.get(key)
  const controlProbability = controlMass === undefined ? 0 : toNumber(controlMass)
  const difference = controlProbability - nullProbability

  return sum + difference ** 2 / nullProbability
}, 0)

if (minimumExpectedCount < MINIMUM_EXPECTED_COUNT) {
  throw new Error(`Smallest expected count ${minimumExpectedCount} is below ${MINIMUM_EXPECTED_COUNT}.`)
}

const bucketIndices = new Map(buckets.map(([key], index) => [key, index]))

function diagnose(seed: number, sample: (random: RandomSource) => readonly number[]) {
  const next = splitmix32(seed)

  let randomDraws = 0
  const random = (): number => {
    randomDraws += 1
    return next()
  }
  const observed = Array.from({ length: buckets.length }, () => 0)

  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const key = sequenceKey(sample(random))
    const bucket = bucketIndices.get(key)

    if (bucket === undefined) {
      throw new Error(`Observed unreachable continuation ${key}.`)
    }

    observed[bucket] += 1
  }

  return {
    seed,
    randomDraws,
    ...chiSquaredGoodnessOfFitTest(observed, probabilities, { minimumExpectedCount: 0 }),
  }
}

const { vocabulary, continuationLimit, target, draft } = model
const sampler = diagnose(
  SAMPLER_SEED,
  (random) =>
    sampleSpeculative({ vocabulary, continuationLimit, target, draft, draftLength: DRAFT_LENGTH, random }).tokens,
)
const biasedControl = diagnose(CONTROL_SEED, (random) => sampleWithTargetCorrection(model, random))
const samplerRejected = sampler.pValue < ALPHA
const controlRejected = biasedControl.pValue < ALPHA

console.log(
  JSON.stringify(
    {
      fixture: fixture.name,
      draftLength: DRAFT_LENGTH,
      samplesPerMethod: SAMPLE_COUNT,
      alpha: ALPHA,
      minimumExpectedCountFloor: MINIMUM_EXPECTED_COUNT,
      controlPearsonDivergence: divergence,
      designNoncentrality: SAMPLE_COUNT * divergence,
      sampler,
      biasedControl,
      controlRejected,
      totalRandomDraws: sampler.randomDraws + biasedControl.randomDraws,
    },
    null,
    2,
  ),
)

if (samplerRejected) {
  throw new Error('The speculative sampler was rejected at the prespecified alpha.')
}

if (!controlRejected) {
  throw new Error('The biased control was not rejected at the prespecified alpha.')
}

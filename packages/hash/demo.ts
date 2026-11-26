import { binomialDistribution, Probability } from 'knotkit/distribution'
import { xxh64 } from 'knotkit/hash'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, RangeInput } from '../../scripts/demos/types'

const DIGEST_BITS = 64
const inputsInput: RangeInput = {
  kind: 'range',
  id: 'inputs',
  label: 'Inputs swept',
  min: 8,
  max: 256,
  step: 8,
  value: 64,
}

function countBits(bits: bigint): number {
  let count = 0

  while (bits !== 0n) {
    bits &= bits - 1n
    count += 1
  }

  return count
}

function avalanche(values?: DemoValues): DemoResult {
  const inputCount = readRange(inputsInput, values)
  const hash = xxh64()
  const encoder = new TextEncoder()
  const flips = (input: Uint8Array): number[] => {
    const digest = hash.bytes(input)

    return Array.from({ length: input.length * 8 }, (_, bit) => {
      const copy = input.slice()

      copy[Math.floor(bit / 8)] ^= 1 << (bit % 8)
      return countBits(hash.bytes(copy) ^ digest)
    })
  }
  const original = encoder.encode('Knotkit!')
  const changed = flips(original)
  const inputs = [
    original,
    ...Array.from({ length: inputCount - 1 }, (_, index) => encoder.encode(String(index).padStart(8, '0'))),
  ]
  const sweep = inputs.flatMap(flips)
  const mean = sweep.reduce((sum, count) => sum + count, 0) / sweep.length
  const deviation = Math.sqrt(sweep.reduce((sum, count) => sum + (count - mean) ** 2, 0) / sweep.length)
  const fairCoin = binomialDistribution({ trials: DIGEST_BITS, successProbability: Probability.make(0.5) })
  const low = Math.min(...sweep)
  const high = Math.max(...sweep)
  const outcomes = Array.from({ length: high - low + 1 }, (_, index) => low + index)
  const observed = outcomes.map((count) => sweep.filter((value) => value === count).length)
  const expected = outcomes.map((count) => sweep.length * fairCoin.probability(count))
  const inside = (target: number): number => Math.min(outcomes.length - 1, Math.max(0, target - low))

  return {
    summary: [
      `XXH64 of "Knotkit!" at seed 0: ${hash.encodeHex(hash.bytes(original))}.`,
      `Flipping each input bit in turn changed between ${Math.min(...changed)} and ${Math.max(...changed)} digest bits.`,
      `Across ${sweep.length.toLocaleString('en-US')} one-bit flips of ${inputCount} inputs: mean ${mean.toFixed(1)} changed bits, SD ${deviation.toFixed(1)}. A fair coin per bit gives ${fairCoin.mean} and ${Math.sqrt(fairCoin.variance)}.`,
      'Use this deterministic fingerprint to identify bytes. Use a cryptographic hash for adversarial inputs.',
    ],
    figures: [
      {
        id: 'digest-bit-changes',
        plots: [
          {
            title: `${sweep.length.toLocaleString('en-US')} one-bit flips: mean ${mean.toFixed(1)}, SD ${deviation.toFixed(1)} bits changed; a fair coin gives ${fairCoin.mean} and ${Math.sqrt(fairCoin.variance)}`,
            xLabel: `Digest bits changed by one flipped input bit (out of ${DIGEST_BITS})`,
            yLabel: 'Flips',
            xTicks: Array.from(new Set([low, 24, 32, 40, high]))
              .toSorted((left, right) => left - right)
              .map((value) => ({ value, label: String(value) })),
            legend: false,
            notes: [
              {
                x: outcomes[inside(22)],
                y: observed[inside(22)],
                text: 'XXH64, seed 0',
                placement: 'left',
                colorIndex: 0,
              },
              {
                x: outcomes[inside(29)],
                y: expected[inside(29)],
                text: `Binomial(${DIGEST_BITS}, 1/2) expectation`,
                placement: 'left',
                colorIndex: 5,
              },
            ],
            series: [
              { label: 'XXH64, seed 0', x: outcomes, y: observed, kind: 'bar' },
              { label: `Binomial(${DIGEST_BITS}, 1/2) expectation`, x: outcomes, y: expected, colorIndex: 5 },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'XXH64 fingerprints',
  context: 'XXH64 turns bytes into a short fingerprint. Flipping an input bit can change many bits in the result.',
  inputs: [inputsInput],
  build: avalanche,
}

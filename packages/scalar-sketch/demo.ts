import {
  uint32CountMinSketch,
  uint32HyperLogLog,
  uint32MinHash,
  uint32SplitBlockBloomFilter,
} from 'knotkit/scalar-sketch'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, Figure, Plot, RangeInput } from '../../scripts/demos/types'

const seedInput: RangeInput = { kind: 'range', id: 'seed', label: 'Seed', min: 1, max: 1000, step: 1, value: 7 }
const defaultSeed = BigInt(seedInput.value)
const countMinKeyCount = 1024
const grouped = new Intl.NumberFormat('en-US').format
const signed = (value: number, digits: number): string => value.toFixed(digits).replace('-', '\u2212')
const percent = (value: number, digits = 1): string => `${signed(value, digits)}%`

function countMinWeight(key: number): number {
  return 1 + Math.floor(countMinKeyCount / (key + 1))
}

function bloom(seed: bigint): Figure {
  const expectedEntries = 1024
  const loads = Array.from({ length: 13 }, (_, step) => 512 + 128 * step)
  const probes = 32_768
  const filter = uint32SplitBlockBloomFilter({ expectedEntries, targetFalsePositiveProbability: 0.01, seed })

  let inserted = 0
  const rates = loads.map((load) => {
    for (; inserted < load; inserted += 1) {
      filter.update(inserted)
    }

    let falsePositives = 0

    for (let index = 0; index < probes; index += 1) {
      if (filter.mightContain(65_536 + index)) {
        falsePositives += 1
      }
    }

    return { load, model: filter.estimatedFalsePositiveProbability * 100, observed: (falsePositives / probes) * 100 }
  })
  const detected = rates.filter((rate) => rate.observed > 0)
  const atDesign = rates.find(({ load }) => load === expectedEntries)
  const pastTarget = rates.find((rate) => rate.observed >= 1)

  return {
    id: 'bloom-filter',
    plots: [
      {
        title: `At its ${grouped(expectedEntries)}-ID design load the filter runs at ${percent(atDesign?.observed ?? 0, 2)}; it passes 1% at ${((pastTarget?.load ?? 0) / expectedEntries).toFixed(1)}× load`,
        xLabel: 'Distinct inserted IDs',
        yLabel: `False positive rate over ${grouped(probes)} absent IDs (%)`,
        yScale: 'log',
        yTicks: [0.01, 0.1, 1].map((value) => ({ value, label: String(value) })),
        xTicks: [512, 1024, 1536, 2048].map((value) => ({ value, label: grouped(value) })),
        references: [
          { axis: 'x', value: expectedEntries, label: 'design load' },
          { axis: 'y', value: 1, label: '1% target' },
        ],
        series: [
          { label: 'Filter model', x: loads, y: rates.map(({ model }) => model), colorIndex: 5 },
          {
            label: 'Observed',
            kind: 'scatter',
            x: detected.map(({ load }) => load),
            y: detected.map((rate) => rate.observed),
            colorIndex: 0,
          },
        ],
      },
    ],
  }
}

function hyperloglog(seed: bigint): Figure {
  const cardinalities = [32, 64, 128, 256, 512, 1024, 2048, 4096]
  const runs = 32
  const panels = [8, 12].map((precision) => {
    const errors: { x: number; y: number }[] = []

    let registers = 0

    for (let run = 0; run < runs; run += 1) {
      const sketch = uint32HyperLogLog({ precision, seed: seed + BigInt(run) })

      registers = sketch.registerCount
      let inserted = 0

      for (const cardinality of cardinalities) {
        for (; inserted < cardinality; inserted += 1) {
          sketch.update(inserted)
          sketch.update(inserted)
        }

        errors.push({ x: cardinality, y: ((sketch.estimate() - cardinality) / cardinality) * 100 })
      }
    }

    const standardError = 104 / Math.sqrt(registers)
    const inside = errors.filter(({ y }) => Math.abs(y) <= standardError).length / errors.length

    return { registers, errors, standardError, inside }
  })
  const reach = Math.max(...panels.flatMap(({ errors }) => errors.map(({ y }) => Math.abs(y))))
  const outer = Math.floor(reach / 5) * 5

  return {
    id: 'hyperloglog',
    plots: panels.map(({ registers, errors, standardError, inside }): Plot => ({
      title: `${grouped(registers)} registers: ${Math.round(inside * 100)}% of estimates within ±${percent(standardError)}`,
      xLabel: 'True distinct IDs (each inserted twice)',
      yLabel: `Relative error of ${runs} seeded runs (%)`,
      xScale: 'log',
      yLimits: [-reach * 1.05, reach * 1.05],
      yTicks: [-outer, ...(standardError > outer / 4 ? [-standardError, standardError] : []), 0, outer].map(
        (value) => ({ value, label: value === 0 ? '0' : percent(value, Number.isInteger(value) ? 0 : 1) }),
      ),
      bands: [
        {
          label: `±1.04/√m = ${percent(standardError)}`,
          x: cardinalities,
          lower: cardinalities.map(() => -standardError),
          upper: cardinalities.map(() => standardError),
          colorIndex: 5,
        },
      ],
      series: [{ label: 'Runs', kind: 'scatter', x: errors.map(({ x }) => x), y: errors.map(({ y }) => y) }],
    })),
  }
}

function countMin(seed: bigint): Figure {
  const errors = [0.2, 0.1, 0.05, 0.025, 0.0125, 0.00625]
  const keys = Array.from({ length: countMinKeyCount }, (_, key) => key)
  const total = keys.reduce((sum, key) => sum + countMinWeight(key), 0)
  const rows = errors.map((epsilon) => {
    const sketch = uint32CountMinSketch({ epsilon, confidence: 0.99, seed })

    for (const key of keys) {
      sketch.update(key, countMinWeight(key))
    }

    const overcounts = keys.map((key) => sketch.estimate(key) - countMinWeight(key))

    return {
      epsilon,
      bytes: sketch.stateByteLength,
      bound: epsilon * total,
      mean: overcounts.reduce((sum, value) => sum + value, 0) / keys.length,
      maximum: Math.max(...overcounts),
    }
  })
  const headroom = rows.map(({ bound, maximum }) => bound / maximum)
  const bytes = rows.map((row) => row.bytes)

  return {
    id: 'count-min',
    plots: [
      {
        title: `The worst overcount stays ${Math.min(...headroom).toFixed(1)}–${Math.max(...headroom).toFixed(1)}× under the epsilon × N guarantee`,
        xLabel: 'Counter state (bytes) and the epsilon that sizes it',
        yLabel: `Overcount on a skewed stream of N = ${grouped(total)} events`,
        xScale: 'log',
        yScale: 'log',
        yLimits: [0.4, 2500],
        yTicks: [1, 10, 100, 1000].map((value) => ({ value, label: grouped(value) })),
        xTicks: rows.map(({ bytes: value, epsilon }) => ({ value, label: `${grouped(value)}\n${epsilon}` })),
        series: [
          { label: 'epsilon × N guarantee', x: bytes, y: rows.map(({ bound }) => bound), colorIndex: 5 },
          { label: 'Worst ID', x: bytes, y: rows.map(({ maximum }) => maximum), colorIndex: 0 },
          { label: 'Mean across IDs', x: bytes, y: rows.map(({ mean }) => mean), colorIndex: 1 },
        ],
      },
    ],
  }
}

function minhash(seed: bigint): Figure {
  const size = 128
  const runs = 8
  const shared = [16, 32, 48, 64, 80, 96, 112]
  const exact = shared.map((intersection) => intersection / (2 * size - intersection))
  const panels = [32, 256].map((signatureSize) => {
    const errors: { x: number; y: number }[] = []

    for (let run = 0; run < runs; run += 1) {
      const reference = uint32MinHash({ signatureSize, seed: seed + BigInt(run) })

      for (let key = 0; key < size; key += 1) {
        reference.update(key)
      }

      for (const [at, intersection] of shared.entries()) {
        const candidate = uint32MinHash({ signatureSize, seed: seed + BigInt(run) })

        for (let key = size - intersection; key < 2 * size - intersection; key += 1) {
          candidate.update(key)
        }

        errors.push({ x: exact[at], y: reference.similarity(candidate) - exact[at] })
      }
    }

    const envelope = exact.map((jaccard) => 2 * Math.sqrt((jaccard * (1 - jaccard)) / signatureSize))
    const inside = errors.filter(({ y }, index) => Math.abs(y) <= envelope[index % shared.length]).length

    return { signatureSize, errors, envelope, inside, worst: Math.max(...errors.map(({ y }) => Math.abs(y))) }
  })
  const reach = Math.max(
    ...panels.flatMap(({ errors, envelope }) => [...envelope, ...errors.map(({ y }) => Math.abs(y))]),
  )

  return {
    id: 'minhash',
    plots: panels.map(({ signatureSize, errors, envelope, inside, worst }): Plot => ({
      title: `${signatureSize} coordinates: ${inside} of ${errors.length} within ±2 SE, worst miss ${worst.toFixed(2)}`,
      xLabel: `Exact Jaccard similarity of two ${size}-ID sets`,
      yLabel: `Estimate − exact, ${runs} seeded runs`,
      yLimits: [-reach * 1.05, reach * 1.05],
      yTicks: [-0.2, -0.1, 0, 0.1, 0.2]
        .filter((value) => Math.abs(value) <= reach)
        .map((value) => ({ value, label: value === 0 ? '0' : signed(value, 1) })),
      xTicks: exact.map((value) => ({ value, label: value.toFixed(2) })),
      bands: [
        {
          label: '±2 standard errors',
          x: exact,
          lower: envelope.map((value) => -value),
          upper: envelope,
          colorIndex: 5,
        },
      ],
      series: [{ label: 'Runs', kind: 'scatter', x: errors.map(({ x }) => x), y: errors.map(({ y }) => y) }],
    })),
  }
}

const scenarios = [
  {
    label: 'Bloom filter: membership and false positives',
    plot: bloom,
    takeaway: 'Membership can return a false positive. The rate rises when a filter fills past its design load.',
  },
  {
    label: 'HyperLogLog: distinct IDs',
    plot: hyperloglog,
    takeaway: 'Repeated updates do not increase cardinality. More registers reduce expected error.',
  },
  {
    label: 'Count-Min: frequencies',
    plot: countMin,
    takeaway: 'Hash collisions raise estimates. More counters reduce collision pressure.',
  },
  {
    label: 'MinHash: Jaccard similarity',
    plot: minhash,
    takeaway: 'Shared coordinates estimate set overlap. More coordinates reduce expected sampling error.',
  },
]

function runAll(values?: DemoValues): DemoResult {
  const seed = BigInt(readRange(seedInput, values))

  return {
    summary: [
      scenarios[0].takeaway,
      'Choose the sketch by the question: membership, distinct count, frequency, or similarity.',
    ],
    figures: scenarios.map(({ plot }) => plot(seed)),
  }
}

export const demo: Demo = {
  title: 'Four questions for probabilistic sketches',
  context: 'A sketch summarizes a stream in bounded space and trades exact answers for a smaller representation.',
  inputs: [seedInput],
  build: runAll,
  choices: scenarios.map(({ label, plot, takeaway }) => ({
    label,
    build: () => ({ summary: [takeaway], figures: [plot(defaultSeed)] }),
  })),
}

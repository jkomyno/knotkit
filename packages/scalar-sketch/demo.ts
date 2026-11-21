import {
  uint32CountMinSketch,
  uint32HyperLogLog,
  uint32MinHash,
  uint32SplitBlockBloomFilter,
} from 'knotkit/scalar-sketch'
import type { Demo, DemoResult, Figure } from '../../scripts/demos/types'

const seed = 7n
const countMinKeyCount = 1024

function countMinWeight(key: number): number {
  return 1 + Math.floor(countMinKeyCount / (key + 1))
}

function bloom(): Figure {
  const loads = [128, 256, 384, 512, 768, 1024, 1536, 2048]
  const expectedEntries = 1024
  const probes = 8192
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
    return { model: filter.estimatedFalsePositiveProbability * 100, observed: (falsePositives / probes) * 100 }
  })
  return {
    id: 'bloom-filter',
    plots: [
      {
        title: 'Bloom filter false positives rise with load',
        xLabel: 'Distinct inserted IDs',
        yLabel: 'False positive rate (%)',
        series: [
          { label: 'Filter model', x: loads, y: rates.map((rate) => rate.model) },
          { label: 'Observed over 8,192 absent IDs', x: loads, y: rates.map((rate) => rate.observed) },
        ],
      },
    ],
  }
}

function hyperloglog(): Figure {
  const cardinalities = [32, 64, 128, 256, 512, 1024, 2048, 4096]
  return {
    id: 'hyperloglog',
    plots: [
      {
        title: 'HyperLogLog estimation error by precision',
        xLabel: 'True distinct IDs',
        yLabel: 'Signed relative error (%)',
        xScale: 'log',
        series: [8, 12].map((precision) => {
          const sketch = uint32HyperLogLog({ precision, seed })
          let inserted = 0
          return {
            label: `Precision ${precision} (${sketch.registerCount} registers)`,
            x: cardinalities,
            y: cardinalities.map((cardinality) => {
              for (; inserted < cardinality; inserted += 1) {
                sketch.update(inserted)
                sketch.update(inserted)
              }
              return ((sketch.estimate() - cardinality) / cardinality) * 100
            }),
          }
        }),
      },
    ],
  }
}

function countMin(): Figure {
  const errors = [0.2, 0.1, 0.05, 0.025, 0.0125, 0.00625]
  const keys = Array.from({ length: countMinKeyCount }, (_, key) => key)
  const rows = errors.map((epsilon) => {
    const sketch = uint32CountMinSketch({ epsilon, confidence: 0.99, seed })
    for (const key of keys) {
      sketch.update(key, countMinWeight(key))
    }
    const overcounts = keys.map((key) => sketch.estimate(key) - countMinWeight(key))
    return {
      bytes: sketch.stateByteLength,
      mean: overcounts.reduce((total, value) => total + value, 0) / keys.length,
      maximum: Math.max(...overcounts),
    }
  })
  return {
    id: 'count-min',
    plots: [
      {
        title: 'Count-Min overestimation as state grows',
        xLabel: 'Counter state (bytes)',
        yLabel: 'Observed overcount (events)',
        xScale: 'log',
        series: [
          { label: 'Worst ID on this trace', x: rows.map((row) => row.bytes), y: rows.map((row) => row.maximum) },
          { label: 'Mean across IDs', x: rows.map((row) => row.bytes), y: rows.map((row) => row.mean) },
        ],
      },
    ],
  }
}

function minhash(): Figure {
  const size = 128
  const shared = [0, 16, 32, 48, 64, 80, 96, 112, size]
  const exact = shared.map((intersection) => intersection / (2 * size - intersection))
  return {
    id: 'minhash',
    plots: [
      {
        title: 'MinHash follows exact Jaccard similarity',
        xLabel: 'Shared IDs in two 128-ID sets',
        yLabel: 'Jaccard similarity (0 to 1)',
        series: [
          { label: 'Exact Jaccard', x: shared, y: exact },
          ...[32, 256].map((signatureSize) => {
            const reference = uint32MinHash({ signatureSize, seed })
            for (let key = 0; key < size; key += 1) {
              reference.update(key)
            }
            return {
              label: `${signatureSize}-coordinate signature`,
              x: shared,
              y: shared.map((intersection) => {
                const candidate = uint32MinHash({ signatureSize, seed })
                for (let key = size - intersection; key < 2 * size - intersection; key += 1) {
                  candidate.update(key)
                }
                return reference.similarity(candidate)
              }),
            }
          }),
        ],
      },
    ],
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

function runAll(): DemoResult {
  return {
    summary: [
      scenarios[0].takeaway,
      'Choose the sketch by the question: membership, distinct count, frequency, or similarity.',
    ],
    figures: scenarios.map(({ plot }) => plot()),
  }
}

export const demo: Demo = {
  title: 'Four questions for probabilistic sketches',
  context: 'A sketch summarizes a stream in bounded space and trades exact answers for a smaller representation.',
  build: runAll,
  choices: scenarios.map(({ label, plot, takeaway }) => ({
    label,
    build: () => ({ summary: [takeaway], figures: [plot()] }),
  })),
}

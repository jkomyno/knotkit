import { DISJOINT_SET_KINDS } from 'knotkit/disjoint-set'
import { benchmarkSink, layoutRows, benchmarkTest } from 'knotkit/testing'
import { test } from 'bun:test'
import { DISJOINT_SET_PRESETS, exhaustive, localitySensitiveHashing } from 'src'
import { bandCandidates } from 'src/bands'
import { groupPairs } from 'src/detect'
import { createSignature } from 'src/injectables'
import { wordWindowIds } from 'src/word-windows'
import { signDocuments } from 'src/signatures'
import { verifyCandidates } from 'src/verify'
import { PINNED_OPTIONS } from '../support/curve'
import { loadFixtures } from '../support/fixtures'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()
const iterations = { iterations: 15, time: 0, warmupIterations: 3, warmupTime: 0 }
const { documents } = loadFixtures()[0].load()
const { wordWindowLength, similarityThreshold } = PINNED_OPTIONS
const windowIds = wordWindowIds(documents, wordWindowLength)
const signatures = signDocuments(windowIds, createSignature(PINNED_OPTIONS))
const candidates: [left: number, right: number][] = []
bandCandidates(signatures, PINNED_OPTIONS)((left, right) => candidates.push([left, right]))
const verify = () =>
  verifyCandidates(
    windowIds,
    (visit) => {
      for (const [left, right] of candidates) {
        visit(left, right)
      }
    },
    similarityThreshold,
  )
const { pairs } = verify()

benchmark('pinned retrieval corpus end to end', async ({ bench }) => {
  const exhaustiveDetector = exhaustive(PINNED_OPTIONS)
  const bandedDetector = localitySensitiveHashing(PINNED_OPTIONS)

  await bench.compare(
    bench('exhaustive', () => {
      sink[0] = exhaustiveDetector.detect(documents).pairs.length
    }),
    bench('locality-sensitive hashing', () => {
      sink[0] = bandedDetector.detect(documents).pairs.length
    }),
    iterations,
  )
})

benchmark('sign word windows', async ({ bench }) => {
  await bench('MinHash', () => {
    sink[0] = signDocuments(windowIds, createSignature(PINNED_OPTIONS)).words[0]
  }).run(iterations)
})

benchmark('index bands and visit candidates', async ({ bench }) => {
  await bench('banding', () => {
    let count = 0
    bandCandidates(
      signatures,
      PINNED_OPTIONS,
    )(() => {
      count += 1
    })
    sink[0] = count
  }).run(iterations)
})

benchmark('verify precomputed candidates', async ({ bench }) => {
  await bench('exact Jaccard', () => {
    sink[0] = verify().pairs.length
  }).run(iterations)
})

benchmark('group verified pairs', async ({ bench }) => {
  const rows = layoutRows(DISJOINT_SET_KINDS, DISJOINT_SET_PRESETS).map(([kind, createDisjointSet]) =>
    bench(kind, () => {
      sink[0] = groupPairs(documents.length, pairs, createDisjointSet).length
    }),
  )

  await bench.compare(...rows, iterations)
})

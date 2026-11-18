import { connectedComponents } from '@knotkit/graph'
import { splitmix32, uniformInt } from '@knotkit/prng'
import { benchmarkSink, layoutRows } from '@knotkit/testing'
import { describe, test } from 'vitest'
import {
  WORD_GRAPH_KINDS,
  WORD_GRAPH_LAYOUTS,
  type WordDictionary,
  type WordGraph,
  type WordGraphKind,
  componentSizes,
  ladderDistribution,
  shortestLadder,
} from 'src'
import { loadFixtures } from '../support/fixtures'

const dictionary: WordDictionary = loadFixtures()[0].load()
const sink = benchmarkSink()
const LAYOUTS = layoutRows(WORD_GRAPH_KINDS, WORD_GRAPH_LAYOUTS)

/**
 * Every representation, built once before timing, so a query row measures the
 * query and the build rows are the only rows that pay for construction.
 */
const GRAPHS: Readonly<Record<WordGraphKind, WordGraph>> = Object.freeze(
  Object.fromEntries(WORD_GRAPH_KINDS.map((kind) => [kind, WORD_GRAPH_LAYOUTS[kind](dictionary)])) as Record<
    WordGraphKind,
    WordGraph
  >,
)

const SEED = 20_261_117
const PAIRS_PER_QUERY = 16

/** A fixed sample of word pairs inside the largest component, drawn once before timing. */
const PAIRS: ReadonlyArray<readonly [string, string]> = (() => {
  const { component } = connectedComponents(GRAPHS['compressed-sparse-row'].adjacency)
  const label = component[dictionary.indexOf('chaos')]
  const reachable = dictionary.words.filter((_word, vertex) => component[vertex] === label)
  const random = splitmix32(SEED)

  return Array.from({ length: PAIRS_PER_QUERY }, () => {
    const from = reachable[uniformInt(random, reachable.length)]
    const to = reachable[uniformInt(random, reachable.length)]

    return [from, to] as const
  })
})()

/** Building is the slowest body here, so the fewest samples: the matrix alone takes milliseconds. */
const BUILD_OPTIONS = {
  iterations: 25,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

/** One full search per iteration, so a row needs only enough samples to settle. */
const QUERY_OPTIONS = {
  iterations: 50,
  time: 0,
  warmupIterations: 5,
  warmupTime: 0,
} as const

describe('WORD_GRAPH_LAYOUTS build (words = 5757, edges = 14135)', () => {
  test('every representation', async ({ bench }) => {
    const rows = LAYOUTS.map(([kind, factory]) =>
      bench(`build / ${kind}`, () => {
        sink[0] = factory(dictionary).adjacency.vertexCount
      }),
    )

    await bench.compare(...rows, BUILD_OPTIONS)
  })
})

describe('shortestLadder (words = 5757, pairs = 16, seed = 20261117)', () => {
  test('every representation', async ({ bench }) => {
    const rows = LAYOUTS.map(([kind]) =>
      bench(`shortestLadder / ${kind}`, () => {
        let words = 0

        for (const [from, to] of PAIRS) {
          words += shortestLadder(GRAPHS[kind], { from, to })?.length ?? 0
        }

        sink[0] = words
      }),
    )

    await bench.compare(...rows, QUERY_OPTIONS)
  })
})

describe('ladderDistribution (words = 5757, source = chaos)', () => {
  test('every representation', async ({ bench }) => {
    const rows = LAYOUTS.map(([kind]) =>
      bench(`ladderDistribution / ${kind}`, () => {
        sink[0] = ladderDistribution(GRAPHS[kind], 'chaos').maxDistance
      }),
    )

    await bench.compare(...rows, QUERY_OPTIONS)
  })
})

describe('componentSizes (words = 5757, edges = 14135)', () => {
  test('every representation', async ({ bench }) => {
    const rows = LAYOUTS.map(([kind]) =>
      bench(`componentSizes / ${kind}`, () => {
        sink[0] = componentSizes(GRAPHS[kind].adjacency)[0]
      }),
    )

    await bench.compare(...rows, QUERY_OPTIONS)
  })
})

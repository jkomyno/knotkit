import { splitmix32, uniformInt } from 'knotkit/prng'
import { benchmarkSink, benchmarkTest } from 'knotkit/testing'
import { expect, test } from 'bun:test'
import {
  type BreadthFirstSearchResult,
  GRAPH_KINDS,
  __GRAPH_LAYOUTS,
  type Graph,
  type GraphEdges,
  type GraphKind,
  breadthFirstSearch,
  dijkstra,
  floydWarshall,
  gridAdjacency,
  transitiveClosure,
} from '../../src'
import { deserializeGraph, serializeGraph } from '../../src/wire'

const benchmark = benchmarkTest(test)

const sink = benchmarkSink()

const BENCH_OPTIONS = { iterations: 30, time: 0, warmupIterations: 5, warmupTime: 0 } as const

const HEAVY_OPTIONS = { ...BENCH_OPTIONS, iterations: 8, warmupIterations: 2 } as const

function randomEdges(vertexCount: number, degree: number, seed: number, weighted: boolean): GraphEdges {
  const random = splitmix32(seed)
  const edgeCount = Math.round(vertexCount * degree)
  const sources = new Int32Array(edgeCount)
  const targets = new Int32Array(edgeCount)
  const weights = weighted ? new Float64Array(edgeCount) : undefined

  for (let edge = 0; edge < edgeCount; edge += 1) {
    sources[edge] = Math.floor((edge * vertexCount) / edgeCount)
    targets[edge] = uniformInt(random, vertexCount)

    if (weights !== undefined) {
      weights[edge] = 1 + uniformInt(random, 7)
    }
  }

  return { sources, targets, weights }
}

function kindsFor(vertexCount: number): GraphKind[] {
  return GRAPH_KINDS.filter((kind) => kind !== 'adjacency-matrix' || vertexCount <= 4_096)
}

function buildAll(vertexCount: number, edges: GraphEdges, weighted: boolean): Array<[GraphKind, Graph]> {
  return kindsFor(vertexCount).map((kind) => [
    kind,
    __GRAPH_LAYOUTS[kind]({
      vertexCount,
      directed: true,
      weighted,
      parallelEdges: kind !== 'adjacency-matrix',
      selfLoops: true,
      edges,
    }),
  ])
}

function rawCsr(vertexCount: number, edges: GraphEdges): { offsets: Int32Array; targets: Int32Array } {
  const offsets = new Int32Array(vertexCount + 1)

  for (const source of edges.sources) {
    offsets[source + 1] += 1
  }

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    offsets[vertex + 1] += offsets[vertex]
  }

  return { offsets, targets: edges.targets.slice() }
}

function rawBreadthFirstSearch(
  csr: { offsets: Int32Array; targets: Int32Array },
  distance: Int32Array,
  queue: Int32Array,
): number {
  const { offsets, targets } = csr

  distance.fill(-1)
  distance[0] = 0
  queue[0] = 0
  let tail = 1

  for (let head = 0; head < tail; head += 1) {
    const vertex = queue[head]

    for (let index = offsets[vertex], end = offsets[vertex + 1]; index < end; index += 1) {
      const neighbor = targets[index]

      if (distance[neighbor] !== -1) {
        continue
      }

      distance[neighbor] = distance[vertex] + 1
      queue[tail] = neighbor
      tail += 1
    }
  }

  return tail
}

function rawBreadthFirstSearchWithParents(
  csr: { offsets: Int32Array; targets: Int32Array },
  vertexCount: number,
): BreadthFirstSearchResult {
  const { offsets, targets } = csr
  const distance = new Int32Array(vertexCount).fill(-1)
  const parent = new Int32Array(vertexCount).fill(-1)
  const queue = new Int32Array(vertexCount)

  distance[0] = 0
  let tail = 1

  for (let head = 0; head < tail; head += 1) {
    const vertex = queue[head]
    const next = distance[vertex] + 1

    for (let index = offsets[vertex], end = offsets[vertex + 1]; index < end; index += 1) {
      const neighbor = targets[index]

      if (distance[neighbor] !== -1) {
        continue
      }

      distance[neighbor] = next
      parent[neighbor] = vertex
      queue[tail] = neighbor
      tail += 1
    }
  }

  return { distance, parent, visitOrder: tail === vertexCount ? queue : queue.slice(0, tail) }
}

function arrayAdjacency(vertexCount: number, edges: GraphEdges): number[][] {
  const rows: number[][] = Array.from({ length: vertexCount }, () => [])

  for (let edge = 0; edge < edges.sources.length; edge += 1) {
    rows[edges.sources[edge]].push(edges.targets[edge])
  }

  return rows
}

function arrayBreadthFirstSearch(rows: number[][]): number {
  const distance = new Map<number, number>([[0, 0]])
  const queue = [0]

  for (let head = 0; head < queue.length; head += 1) {
    const vertex = queue[head]

    for (const neighbor of rows[vertex]) {
      if (distance.has(neighbor)) {
        continue
      }

      distance.set(neighbor, distance.get(vertex)! + 1)
      queue.push(neighbor)
    }
  }

  return queue.length
}

function mapAdjacency(edges: GraphEdges): Map<number, number[]> {
  const rows = new Map<number, number[]>()

  for (let edge = 0; edge < edges.sources.length; edge += 1) {
    const row = rows.get(edges.sources[edge])

    if (row === undefined) {
      rows.set(edges.sources[edge], [edges.targets[edge]])
    } else {
      row.push(edges.targets[edge])
    }
  }

  return rows
}

function mapBreadthFirstSearch(rows: Map<number, number[]>): number {
  const seen = new Set<number>([0])
  const queue = [0]

  for (let head = 0; head < queue.length; head += 1) {
    for (const neighbor of rows.get(queue[head]) ?? []) {
      if (seen.has(neighbor)) {
        continue
      }

      seen.add(neighbor)
      queue.push(neighbor)
    }
  }

  return queue.length
}

const SPARSE_VERTICES = 100_000

for (const degree of [1.3, 10, 100]) {
  benchmark(`breadthFirstSearch (n = 100,000, m / n = ${degree})`, async ({ bench }) => {
    const graphs = buildAll(SPARSE_VERTICES, randomEdges(SPARSE_VERTICES, degree, 0x5eed, false), false)
    const canonical = graphs[0][1].edges()
    const csr = rawCsr(SPARSE_VERTICES, canonical)
    const rows = arrayAdjacency(SPARSE_VERTICES, canonical)
    const map = mapAdjacency(canonical)
    const distance = new Int32Array(SPARSE_VERTICES)
    const queue = new Int32Array(SPARSE_VERTICES)
    const options = degree >= 100 ? HEAVY_OPTIONS : BENCH_OPTIONS
    const expected = rawBreadthFirstSearchWithParents(csr, SPARSE_VERTICES)

    for (const [kind, graph] of graphs) {
      expect({ kind, ...breadthFirstSearch(graph, { sources: [0] }) }).toStrictEqual({ kind, ...expected })
    }

    expect(rawBreadthFirstSearch(csr, distance, queue)).toBe(expected.visitOrder.length)
    expect(arrayBreadthFirstSearch(rows)).toBe(expected.visitOrder.length)
    expect(mapBreadthFirstSearch(map)).toBe(expected.visitOrder.length)

    await bench.compare(
      ...graphs.map(([kind, graph]) =>
        bench(`kind = ${kind}`, () => {
          sink[0] = breadthFirstSearch(graph, { sources: [0] }).visitOrder.length
        }),
      ),
      bench('hand-rolled CSR loop', () => {
        sink[0] = rawBreadthFirstSearch(csr, distance, queue)
      }),
      bench('hand-rolled CSR loop, same outputs', () => {
        sink[0] = rawBreadthFirstSearchWithParents(csr, SPARSE_VERTICES).visitOrder.length
      }),
      bench('number[][] and an Array queue', () => {
        sink[0] = arrayBreadthFirstSearch(rows)
      }),
      bench('Map<number, number[]>', () => {
        sink[0] = mapBreadthFirstSearch(map)
      }),
      options,
    )
  })
}

benchmark('construction (n = 100,000, m / n = 10)', async ({ bench }) => {
  const edges = randomEdges(SPARSE_VERTICES, 10, 0x5eed, true)
  const tuples = Array.from(
    edges.sources,
    (source, edge) => [source, edges.targets[edge], edges.weights![edge]] as const,
  )
  const flags = {
    vertexCount: SPARSE_VERTICES,
    directed: true,
    weighted: true,
    parallelEdges: true,
    selfLoops: true,
  } as const

  await bench.compare(
    ...kindsFor(SPARSE_VERTICES).flatMap((kind) => [
      bench(`kind = ${kind}, from columns`, () => {
        sink[0] = __GRAPH_LAYOUTS[kind]({ ...flags, edges }).edgeCount
      }),
      bench(`kind = ${kind}, from tuples`, () => {
        sink[0] = __GRAPH_LAYOUTS[kind]({ ...flags, edges: tuples }).edgeCount
      }),
    ]),
    HEAVY_OPTIONS,
  )
})

benchmark('dijkstra (n = 100,000, m / n = 10, weights 1 … 7)', async ({ bench }) => {
  const edges = randomEdges(SPARSE_VERTICES, 10, 0x5eed, true)
  const graphs = buildAll(SPARSE_VERTICES, edges, true)

  await bench.compare(
    ...graphs.map(([kind, graph]) =>
      bench(`kind = ${kind}`, () => {
        sink[0] = dijkstra(graph, { sources: [0] }).distance[SPARSE_VERTICES - 1]
      }),
    ),
    HEAVY_OPTIONS,
  )
})

const DENSE_VERTICES = 2_000

for (const density of [0.05, 0.25, 0.5]) {
  benchmark(`dense graphs (n = 2,000, density = ${density})`, async ({ bench }) => {
    const random = splitmix32(0xd15e)
    const pairs: Array<readonly [number, number]> = []

    for (let from = 0; from < DENSE_VERTICES; from += 1) {
      for (let to = 0; to < DENSE_VERTICES; to += 1) {
        if (uniformInt(random, 1_000_000) < density * 1_000_000) {
          pairs.push([from, to])
        }
      }
    }

    const graphs = GRAPH_KINDS.map(
      (kind) =>
        [
          kind,
          __GRAPH_LAYOUTS[kind]({
            vertexCount: DENSE_VERTICES,
            directed: true,
            weighted: false,
            selfLoops: true,
            edges: pairs,
          }),
        ] as const,
    )
    const probes = Int32Array.from({ length: 200_000 }, () => uniformInt(random, DENSE_VERTICES))

    await bench.compare(
      ...graphs.map(([kind, graph]) =>
        bench(`hasEdge, kind = ${kind}`, () => {
          let hits = 0

          for (let index = 0; index < probes.length; index += 2) {
            if (graph.hasEdge(probes[index], probes[index + 1])) {
              hits += 1
            }
          }

          sink[0] = hits
        }),
      ),
      BENCH_OPTIONS,
    )

    await bench.compare(
      ...graphs.map(([kind, graph]) =>
        bench(`breadthFirstSearch, kind = ${kind}`, () => {
          sink[0] = breadthFirstSearch(graph, { sources: [0] }).visitOrder.length
        }),
      ),
      BENCH_OPTIONS,
    )
  })
}

const CLOSURE_VERTICES = 2_000

function acyclicEdges(vertexCount: number, degree: number, seed: number): GraphEdges {
  const random = splitmix32(seed)
  const edgeCount = Math.round(vertexCount * degree)
  const sources = new Int32Array(edgeCount)
  const targets = new Int32Array(edgeCount)

  for (let edge = 0; edge < edgeCount; edge += 1) {
    const source = Math.floor((edge * (vertexCount - 1)) / edgeCount)

    sources[edge] = source
    targets[edge] = source + 1 + uniformInt(random, vertexCount - source - 1)
  }

  return { sources, targets, weights: undefined }
}

for (const [shape, degree] of [
  ['random', 1.3],
  ['random', 10],
  ['acyclic', 1.3],
  ['acyclic', 10],
] as const) {
  benchmark(`transitiveClosure (n = 2,000, m / n = ${degree}, shape = ${shape})`, async ({ bench }) => {
    const edges =
      shape === 'random'
        ? randomEdges(CLOSURE_VERTICES, degree, 0xc105, false)
        : acyclicEdges(CLOSURE_VERTICES, degree, 0xc105)
    const graphs = buildAll(CLOSURE_VERTICES, edges, false)
    const [baselineKind, baselineGraph] = graphs[0]
    const expected = transitiveClosure(baselineGraph)

    for (const [kind, graph] of graphs) {
      expect({ kind, ...transitiveClosure(graph) }).toStrictEqual({ kind, ...expected })
    }

    await bench.compare(
      ...graphs.map(([kind, graph]) =>
        bench(`kind = ${kind}`, () => {
          sink[0] = transitiveClosure(graph).rows.length
        }),
      ),
      bench(`breadthFirstSearch from every vertex, kind = ${baselineKind}`, () => {
        let reached = 0

        for (let source = 0; source < CLOSURE_VERTICES; source += 1) {
          reached += breadthFirstSearch(baselineGraph, { sources: [source] }).visitOrder.length
        }

        sink[0] = reached
      }),
      HEAVY_OPTIONS,
    )
  })
}

benchmark('transitiveClosure against floydWarshall (n = 500, m / n = 2)', async ({ bench }) => {
  const [[, graph]] = buildAll(500, randomEdges(500, 2, 0xc105, false), false)

  await bench.compare(
    bench('transitiveClosure', () => {
      sink[0] = transitiveClosure(graph).rows.length
    }),
    bench('floydWarshall', () => {
      const result = floydWarshall(graph)

      sink[0] = result.negativeCycle ? -1 : result.distance.length
    }),
    HEAVY_OPTIONS,
  )
})

benchmark('edges, conversion, serializeGraph, and deserializeGraph (n = 100,000, m / n = 10)', async ({ bench }) => {
  const edges = randomEdges(SPARSE_VERTICES, 10, 0x5eed, true)
  const graphs = buildAll(SPARSE_VERTICES, edges, true)
  const artifacts = new Map(graphs.map(([kind, graph]) => [kind, serializeGraph(graph)]))

  await bench.compare(
    ...graphs.flatMap(([kind, graph]) => [
      bench(`edges(), kind = ${kind}`, () => {
        sink[0] = graph.edges().sources.length
      }),
      bench(`serializeGraph, kind = ${kind}`, () => {
        sink[0] = serializeGraph(graph).byteLength
      }),
      bench(`deserializeGraph, kind = ${kind}`, () => {
        sink[0] = deserializeGraph(artifacts.get(kind)!).edgeCount
      }),
      ...kindsFor(SPARSE_VERTICES)
        .filter((other) => other !== kind)
        .map((other) =>
          bench(`convert ${kind} to ${other}`, () => {
            sink[0] = __GRAPH_LAYOUTS[other]({
              vertexCount: SPARSE_VERTICES,
              directed: true,
              weighted: true,
              parallelEdges: true,
              selfLoops: true,
              edges: graph.edges(),
            }).edgeCount
          }),
        ),
    ]),
    HEAVY_OPTIONS,
  )
})

benchmark('gridAdjacency (rows = 1,000, columns = 1,000)', async ({ bench }) => {
  const random = splitmix32(0x9e1d)
  const walls = Uint8Array.from({ length: 1_000_000 }, () => (uniformInt(random, 10) < 3 ? 1 : 0))

  walls[0] = 0
  const board = gridAdjacency({ rows: 1_000, columns: 1_000, open: (cell) => walls[cell] === 0 })
  const distance = new Int32Array(1_000_000)
  const queue = new Int32Array(1_000_000)

  await bench.compare(
    bench('breadthFirstSearch over 30% walls', () => {
      sink[0] = breadthFirstSearch(board, { sources: [0] }).visitOrder.length
    }),
    bench('hand-rolled grid loop over the same walls', () => {
      distance.fill(-1)
      distance[0] = 0
      queue[0] = 0
      let tail = 1

      for (let head = 0; head < tail; head += 1) {
        const cell = queue[head]
        const row = Math.floor(cell / 1_000)
        const column = cell - row * 1_000

        for (const next of [cell - 1_000, column > 0 ? cell - 1 : -1, column < 999 ? cell + 1 : -1, cell + 1_000]) {
          if (next < 0 || next >= 1_000_000 || walls[next] === 1 || distance[next] !== -1) {
            continue
          }

          distance[next] = distance[cell] + 1
          queue[tail] = next
          tail += 1
        }
      }

      sink[0] = tail
    }),
    HEAVY_OPTIONS,
  )
})

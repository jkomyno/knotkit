import { indexedDisjointSet, objectDisjointSet, structOfArraysDisjointSet } from 'knotkit/disjoint-set'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function mergeNetwork(): DemoResult {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const index = indexedDisjointSet(ids.length)
  const object = objectDisjointSet(ids)
  const columns = structOfArraysDisjointSet(ids)
  const edges: readonly (readonly [number, number])[] = [
    [0, 1],
    [1, 2],
    [0, 2],
    [3, 4],
    [5, 6],
    [4, 6],
    [3, 6],
    [2, 3],
    [2, 4],
    [4, 7],
  ]
  const steps = [0]
  const components = [index.setCount]
  const successful = [0]
  const redundant = [0]
  let merged = 0
  for (const [left, right] of edges) {
    if (index.unite(left, right)) {
      merged += 1
    }
    const leftId = ids[left]
    const rightId = ids[right]
    object.unite(leftId, rightId)
    columns.unite(leftId, rightId)
    const step = steps.length
    steps.push(step)
    components.push(index.setCount)
    successful.push(merged)
    redundant.push(step - merged)
  }

  return {
    summary: [
      `${edges.length} edges: ${merged} connected separate components, ${edges.length - merged} joined already-connected nodes.`,
      `Remaining components across indexed, object, and struct-of-arrays: ${index.setCount}, ${object.setCount}, ${columns.setCount}.`,
    ],
    figures: [
      {
        id: 'connectivity',
        plots: [
          {
            title: 'Connectivity as edges arrive',
            xLabel: 'Edges processed (count)',
            yLabel: 'Components or edges (count)',
            series: [
              { label: 'Remaining components', x: steps, y: components, kind: 'step' },
              { label: 'Successful unions', x: steps, y: successful, kind: 'step' },
              { label: 'Already connected', x: steps, y: redundant, kind: 'step' },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Detect redundant edges as a graph grows',
  context:
    'A disjoint set tracks which vertices are connected as edges arrive. An edge within one group leaves the groups unchanged.',
  build: mergeNetwork,
}

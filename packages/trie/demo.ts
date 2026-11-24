import { uncompressedSegmentedTrie, compressedSegmentedTrie } from 'knotkit/trie'
import { serializeSegmentedTrie } from 'knotkit/trie/wire'
import { stringCodec } from 'knotkit/wire'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, RangeInput } from '../../scripts/demos/types'

const routesInput: RangeInput = { kind: 'range', id: 'routes', label: 'Routes', min: 4, max: 128, step: 4, value: 32 }

function routing(values?: DemoValues): DemoResult {
  const branchDepths = [1, 2, 4, 6, 8, 12, 16]
  const routeCount = readRange(routesInput, values)
  const depth = Math.max(...branchDepths)
  const suffix = Array.from({ length: depth }, (_, level) => `part-${level}`)
  const entries = Array.from({ length: routeCount }, (_, route) => ({
    segments: ['api', `team-${route}`, ...suffix],
    value: `handler-${route}`,
  }))
  const query = [...entries[0].segments, 'report', 'daily']
  const layouts = [uncompressedSegmentedTrie(entries), compressedSegmentedTrie(entries)]
  const matches = layouts.map((layout) => layout.longestPrefix(query)?.value)
  const bytes = layouts.map((layout) => serializeSegmentedTrie(layout, stringCodec).byteLength)
  const uncompressed = branchDepths.map((length) => 2 + routeCount * (1 + length))
  const compressed = 2 + routeCount

  return {
    summary: [
      `Routes for the extended path (uncompressed / compressed): ${matches.join(' / ')}.`,
      'One node per route suffices after compressing its unbranched suffix.',
      `At depth ${depth}, serialized bytes (uncompressed / compressed): ${bytes.join(' / ')}.`,
    ],
    figures: [
      {
        id: 'route-storage',
        plots: [
          {
            title: `Compressed stays at ${compressed} nodes; uncompressed adds ${routeCount} per segment, ${Math.round((uncompressed.at(-1) ?? compressed) / compressed)}× at depth ${depth}`,
            xLabel: 'Unbranched suffix length (segments)',
            yLabel: `Nodes each layout allocates for ${routeCount} routes, counted by its rule`,
            xTicks: [1, 4, 8, 12, 16].map((value) => ({ value, label: String(value) })),
            yTicks: [compressed, ...uncompressed.filter((_, index) => branchDepths[index] % 4 === 0)].map((value) => ({
              value,
              label: String(value),
            })),
            series: [
              { label: 'Uncompressed', x: branchDepths, y: uncompressed, colorIndex: 5 },
              { label: 'Compressed', x: branchDepths, y: branchDepths.map(() => compressed), colorIndex: 0 },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'Longest-prefix routing with two trie layouts',
  context:
    'A trie matches the longest route prefix. Compression folds runs of tokens with no branches into single edges.',
  inputs: [routesInput],
  build: routing,
}

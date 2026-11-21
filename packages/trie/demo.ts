import { segmentedTrie, segmentedTrieCompressed } from 'knotkit/trie'
import { serializeSegmentedTrie } from 'knotkit/trie/wire'
import { stringCodec } from 'knotkit/wire'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function routing(): DemoResult {
  const branchDepths = [1, 2, 4, 6, 8, 12, 16]
  const routeCount = 32
  const depth = Math.max(...branchDepths)
  const suffix = Array.from({ length: depth }, (_, level) => `part-${level}`)
  const entries = Array.from({ length: routeCount }, (_, route) => ({
    segments: ['api', `team-${route}`, ...suffix],
    value: `handler-${route}`,
  }))
  const query = [...entries[0].segments, 'report', 'daily']
  const layouts = [segmentedTrie(entries), segmentedTrieCompressed(entries)]
  const matches = layouts.map((layout) => layout.longestPrefix(query)?.value)
  const bytes = layouts.map((layout) => serializeSegmentedTrie(layout, stringCodec).byteLength)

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
            title: 'Node count for 32 routes with long suffixes',
            xLabel: 'Unbranched suffix length (segments)',
            yLabel: 'Modeled storage (nodes)',
            series: [
              {
                label: 'Uncompressed',
                x: branchDepths,
                y: branchDepths.map((length) => 2 + routeCount * (1 + length)),
              },
              { label: 'Compressed', x: branchDepths, y: branchDepths.map(() => 2 + routeCount) },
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
  build: routing,
}

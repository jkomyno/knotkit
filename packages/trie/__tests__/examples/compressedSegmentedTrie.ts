import { compressedSegmentedTrie } from 'knotkit/trie'

/** Same contract as `uncompressedSegmentedTrie`; long unbranched routes fold into one edge each. */
export default function example(): unknown[] {
  const routes = compressedSegmentedTrie<string>([
    { segments: ['api', 'v1', 'users', 'list'], value: 'listUsers' },
    { segments: ['api', 'v1', 'orders', 'list'], value: 'listOrders' },
    { segments: [], value: 'fallback' },
  ])

  return [routes.kind, routes.longestPrefix(['api', 'v1', 'users', 'list', 'page']), routes.has(['api'])]
}

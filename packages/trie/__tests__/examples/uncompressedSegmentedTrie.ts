import { uncompressedSegmentedTrie } from 'knotkit/trie'

/** Route a query to its longest stored prefix; a query no key prefixes misses (`undefined`, shown as `null`). */
export default function example(): unknown[] {
  const catalog = uncompressedSegmentedTrie(
    ['google', 'google_analytics', 'zoho'].map((slug, index) => ({ segments: slug.split('_'), value: index })),
  )

  return [
    catalog.longestPrefix('google_analytics_run_report'.split('_')),
    catalog.longestPrefix(['zillow', 'list']) ?? null,
  ]
}

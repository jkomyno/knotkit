import { expect, test } from 'bun:test'
import { compareQuery, queries } from '../lib/hybrid-docs-demo'
import { hybridDocSearch } from './hybrid-docs-search'

test('returns the target module by API name, by paraphrase, and by both signals', () => {
  const exact = compareQuery(queries[0].text)
  const paraphrase = compareQuery(queries[1].text)
  const agreement = compareQuery(queries[2].text)

  expect(exact.rankings[0]).toEqual(['graph'])
  expect(exact.rankings[2][0]).toBe('graph')
  expect(paraphrase.rankings[0]).toEqual([])
  expect(paraphrase.rankings[1][0]).toBe('rate-limit')
  expect(paraphrase.rankings[2][0]).toBe('rate-limit')
  expect(agreement.rankings.map((ranking) => ranking[0])).toEqual(['sampling', 'sampling', 'sampling'])
  expect(queries).toHaveLength(3)
})

test('searches custom text by keyword before an embedding arrives', () => {
  const result = compareQuery('leastRecentlyUsedCache')

  expect(result.example).toBeUndefined()
  expect(result.rankedSemantically).toBe(false)
  expect(result.rankings).toEqual([['cache'], [], []])
})

test('fusion promotes a document that ranks well on both lists and emits each document once', () => {
  const search = hybridDocSearch([
    { text: 'cache cache', embedding: [0, 1] },
    { text: 'cache eviction', embedding: [0.8, 0.6] },
    { text: 'store', embedding: [1, 0] },
  ])
  const { keyword, semantic, hybrid } = search('cache', Float32Array.of(1, 0))

  expect(keyword).toEqual([0, 1])
  expect(semantic).toEqual([2, 1, 0])
  expect(hybrid).toEqual([0, 1, 2])
})

import { asyncCache, sieveCache } from 'knotkit/cache'

/** Share one load across two requests for a missing key. */
export default async function example(): Promise<{ loadCalls: number; values: string[] }> {
  const cache = asyncCache(sieveCache<string, string>({ capacity: 2 }))

  let loadCalls = 0

  const load = () => {
    loadCalls += 1
    return Promise.resolve('result')
  }
  const values = await Promise.all([cache.getOrCompute('search', load), cache.getOrCompute('search', load)])

  return { loadCalls, values }
}

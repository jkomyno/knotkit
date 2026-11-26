import { sieveCache } from 'knotkit/cache'

const cache = sieveCache<number, string>({ capacity: 1_000 })
let evicted = 0

// 100 hot keys, read again between 20,000 inserts of keys seen once.
const hot = Array.from({ length: 100 }, (_, index) => index)

for (const key of hot) {
  cache.set(key, `value-${key}`)
}

for (let index = 100; index < 20_100; index += 1) {
  cache.get(index % 100)
  evicted += cache.set(index, `value-${index}`).length
}

cache.size // 1000
evicted // 19100, every insert after the first 1,000 evicted one entry
hot.every((key) => cache.peek(key) !== undefined) // true, a read marks a key and the eviction hand skips it
cache.peek(1_000) // undefined, a key read once is gone

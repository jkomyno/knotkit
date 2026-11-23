import { sieveCache } from 'knotkit/cache'

const cache = sieveCache<string, number>({ capacity: 2 })

cache.set('a', 1) // []
cache.set('b', 2) // []
cache.get('a') // 1
cache.set('c', 3) // [{ key: 'b', value: 2 }], what was evicted to make room
cache.peek('b') // undefined
cache.size // 2

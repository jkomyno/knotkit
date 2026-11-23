import { roaringBitset } from 'knotkit/bitset'
import { deserializeBitset, serializeBitset } from 'knotkit/bitset/wire'

const ids = roaringBitset({ items: [7, 42, 2 ** 31] })
const bytes = serializeBitset(ids, { integrity: true }) // a Uint8Array to store anywhere

const restored = deserializeBitset(bytes)
restored.kind // 'roaring'
restored.has(42) // true
restored.size // 3

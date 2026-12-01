import { mapInputOrder, numberOrder } from 'knotkit/heap'
import { decodeUint32Key, encodeUint32Key } from 'knotkit/key-encoding'
import { restartPointSortedBlock } from 'knotkit/sorted-block'
import { deserializeSortedBlock, serializeSortedBlock } from 'knotkit/sorted-block/wire'
import { mergeSorted } from 'knotkit/sorted-merge'

type Event = readonly [id: number, name: string]

const shards = Array.from({ length: 3 }, (_, shard) =>
  Array.from({ length: 3_000 }, (_unused, index): Event => {
    const id = index * 3 + shard

    return [id, `event-${id}`]
  }),
)

const byId = mapInputOrder(numberOrder, ([id]: Event) => id)
const utf8 = new TextEncoder()

function* encodedEntries() {
  for (const [id, name] of mergeSorted(byId, shards)) {
    yield [encodeUint32Key(id), utf8.encode(name)] as const
  }
}

const packed = restartPointSortedBlock(encodedEntries())
const fullKeys = restartPointSortedBlock(encodedEntries(), { restartInterval: 1 })
const block = deserializeSortedBlock(serializeSortedBlock(packed, { integrity: true }))
const range = block.entries(encodeUint32Key(5_000), encodeUint32Key(5_004))
const ids = Array.from(range, ([key]) => decodeUint32Key(key))

block.size // 9000
ids // [5000, 5001, 5002, 5003]
packed.byteLength < fullKeys.byteLength // true

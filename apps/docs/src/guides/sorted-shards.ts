import { mapInputOrder, numberOrder } from 'knotkit/heap'
import { decodeUint32Key, encodeUint32Key } from 'knotkit/key-encoding'
import { restartPointSortedBlock } from 'knotkit/sorted-block'
import { deserializeSortedBlock, serializeSortedBlock } from 'knotkit/sorted-block/wire'
import { mergeSorted } from 'knotkit/sorted-merge'

type Event = readonly [id: number, name: string]

export const shards: readonly (readonly Event[])[] = [
  [
    [3, 'created'],
    [17, 'queued'],
    [42, 'retry'],
  ],
  [
    [5, 'started'],
    [23, 'uploaded'],
  ],
  [
    [8, 'validated'],
    [31, 'indexed'],
    [56, 'done'],
  ],
]

const byId = mapInputOrder(numberOrder, ([id]: Event) => id)
const utf8 = new TextEncoder()

function* encodedEntries() {
  for (const [id, name] of mergeSorted(byId, shards)) {
    yield [encodeUint32Key(id), utf8.encode(name)] as const
  }
}

export const bytes = serializeSortedBlock(restartPointSortedBlock(encodedEntries()), { integrity: true })
export const block = deserializeSortedBlock(bytes)

export function readIds(from: number, to: number): number[] {
  return Array.from(block.entries(encodeUint32Key(from), encodeUint32Key(to)), ([key]) => decodeUint32Key(key))
}

block.kind // 'restart-point'
block.size // 8
readIds(20, 40) // [23, 31]

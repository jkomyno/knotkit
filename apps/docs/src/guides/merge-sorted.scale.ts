import { numberOrder } from 'knotkit/heap'
import { mergeSorted } from 'knotkit/sorted-merge'

let reads = 0

// 16 shards holding the ids 0 to 65,535 between them, each shard already sorted.
function* shard(index: number): Generator<number> {
  for (let offset = 0; offset < 4_096; offset += 1) {
    reads += 1
    yield index + offset * 16
  }
}

const shards = Array.from({ length: 16 }, (_, index) => shard(index))

const page: number[] = []

for (const id of mergeSorted(numberOrder, shards)) {
  page.push(id)

  if (page.length === 32) {
    break // closes every shard
  }
}

page.length // 32
page.at(-1) // 31, the last id a 32-row page needs
reads // 47, out of the 65,536 ids the shards hold

import { numberOrder } from 'knotkit/heap'
import { mergeSorted } from 'knotkit/sorted-merge'

const shards = [
  [1, 4, 9, 12],
  [2, 3, 10],
  [5, 6, 7, 8],
]

const firstFive: number[] = []

for (const id of mergeSorted(numberOrder, shards)) {
  firstFive.push(id)

  if (firstFive.length === 5) {
    break // closes every shard; the rest is never read
  }
}

firstFive // [1, 2, 3, 4, 5]

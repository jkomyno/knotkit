import { numberOrder } from 'knotkit/heap'
import { mergeSortedAsync } from 'knotkit/sorted-merge'

async function* remoteKeys(): AsyncGenerator<number> {
  yield 2
  yield 4
}

export default async function example(): Promise<number[]> {
  const prefix: number[] = []

  for await (const key of mergeSortedAsync(numberOrder, [remoteKeys(), [1, 3]])) {
    prefix.push(key)

    if (prefix.length === 3) {
      break
    }
  }

  return prefix
}

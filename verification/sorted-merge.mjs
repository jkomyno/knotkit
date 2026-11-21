import { mergeSorted } from 'knotkit/sorted-merge'

const order = (left, right) => left[0] - right[0]

export const sortedMerge = {
  pkg: 'sorted-merge',
  factory: 'mergeSorted',
  kinds: [],
  model: 'SortedMerge',
  actions: ['append zero to source 0', 'append zero to source 1', 'append one to source 0', 'append one to source 1'],
  depth: 5,
  replay(history) {
    const inputs = [[], []]
    for (const [index, operation] of history.entries()) {
      const source = (operation - 1) % 2
      const key = Math.floor((operation - 1) / 2)
      inputs[source].push([key, source, index + 1])
    }
    return Array.from(
      mergeSorted(
        order,
        inputs.map((input) => input.toSorted(order)),
      ),
    )
  },
}

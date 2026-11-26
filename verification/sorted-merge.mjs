import { mergeSorted, mergeSortedAsync } from 'knotkit/sorted-merge'

const order = (left, right) => left[0] - right[0]

// Mirrors SortedMerge.tla: action i appends key floor((i - 1) / 2) to source (i - 1) % 2, tagged with its arrival.
function sortedInputs(history) {
  const inputs = [[], []]

  for (const [index, operation] of history.entries()) {
    const source = (operation - 1) % 2
    const key = Math.floor((operation - 1) / 2)

    inputs[source].push([key, source, index + 1])
  }

  return inputs.map((input) => input.toSorted(order))
}

// Each item and the exhaustion arrive after a microtask, so reads from the two sources interleave.
async function* deferred(items) {
  for (const item of items) {
    await Promise.resolve()
    yield item
  }

  await Promise.resolve()
}

const plan = {
  pkg: 'sorted-merge',
  kinds: [],
  model: 'SortedMerge',
  actions: ['append zero to source 0', 'append zero to source 1', 'append one to source 0', 'append one to source 1'],
  depth: 5,
}

export const sortedMerge = [
  { ...plan, factory: 'mergeSorted', replay: (history) => Array.from(mergeSorted(order, sortedInputs(history))) },
  {
    ...plan,
    factory: 'mergeSortedAsync',
    scenario: 'async',
    replay: (history) => Array.fromAsync(mergeSortedAsync(order, sortedInputs(history).map(deferred))),
  },
  {
    ...plan,
    factory: 'mergeSortedAsync',
    scenario: 'mixed',
    replay: (history) => {
      const [first, second] = sortedInputs(history)

      return Array.fromAsync(mergeSortedAsync(order, [deferred(first), second]))
    },
  },
]

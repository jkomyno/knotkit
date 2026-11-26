import { mapInputOrder, maxBinaryHeap, numberOrder } from 'knotkit/heap'

// Each candidate reaches some users; pick the two that reach the most users together.
const audiences = [
  ['ada', 'grace', 'alan'],
  ['grace', 'alan'],
  ['edsger', 'barbara'],
  ['ada', 'edsger'],
]

const reached = new Set<string>()
const gainOf = (index: number): number => (audiences[index] ?? []).filter((user) => !reached.has(user)).length

interface Candidate {
  readonly index: number
  /** The gain when last computed: an upper bound, because gains only shrink as the set grows. */
  readonly gain: number
}

const byGain = mapInputOrder(numberOrder, (candidate: Candidate) => candidate.gain)
const frontier = maxBinaryHeap(
  byGain,
  audiences.map((_, index) => ({ index, gain: gainOf(index) })),
)

const picks: number[] = []

while (picks.length < 2) {
  const top = frontier.peek()
  const fresh = gainOf(top.index)

  if (fresh < top.gain) {
    frontier.replaceRoot({ ...top, gain: fresh }) // stale bound: lower it and look again
    continue
  }

  frontier.pop()
  picks.push(top.index)

  for (const user of audiences[top.index] ?? []) {
    reached.add(user)
  }
}

picks // [0, 2]
reached.size // 5

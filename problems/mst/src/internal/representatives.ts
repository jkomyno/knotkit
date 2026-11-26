import type { EdgeOrder } from './edge-order'

/** Sort at most five items in place by insertion. */
function sortSmall(items: number[], edgeId: Int32Array, order: EdgeOrder): number[] {
  for (let index = 1; index < items.length; index += 1) {
    const item = items[index]

    let slot = index

    while (slot > 0 && order.before(edgeId[item], edgeId[items[slot - 1]])) {
      items[slot] = items[slot - 1]
      slot -= 1
    }

    items[slot] = item
  }

  return items
}

/** The item of the given 0-based rank, by deterministic median-of-medians selection (Blum et al. 1973). */
function select(items: readonly number[], rank: number, edgeId: Int32Array, order: EdgeOrder): number {
  if (items.length <= 5) {
    return sortSmall([...items], edgeId, order)[rank]
  }

  const medians: number[] = []

  for (let start = 0; start < items.length; start += 5) {
    const group = sortSmall(items.slice(start, start + 5), edgeId, order)

    medians.push(group[(group.length - 1) >> 1])
  }

  const pivot = select(medians, (medians.length - 1) >> 1, edgeId, order)
  const lower: number[] = []
  const upper: number[] = []

  for (const item of items) {
    if (item !== pivot) {
      if (order.before(edgeId[item], edgeId[pivot])) {
        lower.push(item)
      } else {
        upper.push(item)
      }
    }
  }

  if (rank < lower.length) {
    return select(lower, rank, edgeId, order)
  }

  if (rank === lower.length) {
    return pivot
  }

  return select(upper, rank - lower.length - 1, edgeId, order)
}

/** Split items into their `count` lightest and the rest, in `O(items)` comparisons. */
function splitLightest(
  items: readonly number[],
  count: number,
  edgeId: Int32Array,
  order: EdgeOrder,
): [number[], number[]] {
  const pivot = select(items, count - 1, edgeId, order)
  const lower: number[] = [pivot]
  const upper: number[] = []

  for (const item of items) {
    if (item !== pivot) {
      if (order.before(edgeId[item], edgeId[pivot])) {
        lower.push(item)
      } else {
        upper.push(item)
      }
    }
  }

  return [lower, upper]
}

/**
 * The `quota` lightest group representatives among `items`, where a
 * group's representative is its lightest admissible edge. Follows Lemma 3.3 of
 * Khanna, Putterman and Song: halve by median selection, scan the light half
 * for passing groups, and recurse, so most edges are never tested.
 */
export function lightestRepresentatives(
  items: ArrayLike<number>,
  quota: number,
  groupOf: (edge: number) => number,
  admissible: (edge: number) => boolean,
  edgeId: Int32Array,
  order: EdgeOrder,
): number[] {
  if (quota === 0 || items.length === 0) {
    return []
  }

  if (items.length <= quota) {
    const best = new Map<number, number>()

    for (const item of Array.from(items)) {
      if (admissible(item)) {
        const group = groupOf(item)
        const current = best.get(group)

        if (current === undefined || order.before(edgeId[item], edgeId[current])) {
          best.set(group, item)
        }
      }
    }

    return [...best.values()]
  }

  const [lower, upper] = splitLightest(Array.from(items), items.length >> 1, edgeId, order)
  const passed = new Set<number>()

  for (const item of lower) {
    if (passed.size === quota) {
      break
    }

    const group = groupOf(item)

    if (!passed.has(group) && admissible(item)) {
      passed.add(group)
    }
  }

  if (passed.size === quota) {
    return lightestRepresentatives(lower, quota, groupOf, admissible, edgeId, order)
  }

  const lowerByGroup = new Map<number, number[]>()

  for (const item of lower) {
    const group = groupOf(item)

    if (passed.has(group)) {
      const members = lowerByGroup.get(group)

      if (members === undefined) {
        lowerByGroup.set(group, [item])
      } else {
        members.push(item)
      }
    }
  }

  const chosen: number[] = []

  for (const members of lowerByGroup.values()) {
    chosen.push(...lightestRepresentatives(members, 1, groupOf, admissible, edgeId, order))
  }

  const rest = upper.filter((item) => !passed.has(groupOf(item)))

  chosen.push(...lightestRepresentatives(rest, quota - passed.size, groupOf, admissible, edgeId, order))

  return chosen
}

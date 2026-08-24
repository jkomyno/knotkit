import type { Tour, TspInstance } from 'src'

function distance(instance: TspInstance, first: number, second: number): number {
  const left = instance.points[first]
  const right = instance.points[second]
  // Spell out the TSPLIB EUC_2D nint(sqrt(dx^2 + dy^2)) contract rather than
  // reusing `cityDistance`'s Math.hypot, so a change to the implementation's
  // rounding convention shows up as an oracle disagreement.
  const deltaX = left.x - right.x
  const deltaY = left.y - right.y
  return Math.round(Math.sqrt(deltaX * deltaX + deltaY * deltaY))
}

/** Independently validate and cost one closed tour. */
export function oracleTourCost(instance: TspInstance, tour: Tour): number {
  if (tour.length !== instance.points.length || new Set(tour).size !== instance.points.length) {
    throw new Error('Oracle tour must contain every city exactly once')
  }

  let cost = 0

  for (const city of tour) {
    if (!Number.isSafeInteger(city) || city < 0 || city >= instance.points.length) {
      throw new Error('Oracle tour contains an out-of-range city')
    }
  }

  for (let position = 0; position < tour.length; position += 1) {
    const city = tour[position]
    const next = tour[(position + 1) % tour.length]

    cost += distance(instance, city, next)
  }

  return cost
}

/** Enumerate every city-zero-anchored tour for small exact optimum checks. */
export function bruteForceOptimalCost(instance: TspInstance): number {
  if (instance.points.length > 10) {
    throw new Error('Brute-force oracle is bounded to at most 10 cities')
  }

  const suffix = Array.from({ length: instance.points.length - 1 }, (_unused, index) => index + 1)
  let best = Number.POSITIVE_INFINITY

  function visit(position: number): void {
    if (position === suffix.length) {
      best = Math.min(best, oracleTourCost(instance, [0, ...suffix]))
      return
    }

    for (let candidate = position; candidate < suffix.length; candidate += 1) {
      const current = suffix[position]
      suffix[position] = suffix[candidate]
      suffix[candidate] = current
      visit(position + 1)
      suffix[candidate] = suffix[position]
      suffix[position] = current
    }
  }

  visit(0)
  return best
}

/** Solve a city-zero-anchored instance through the Held–Karp subset dynamic program. */
export function heldKarpOptimalCost(instance: TspInstance): number {
  if (instance.points.length > 20) {
    throw new Error('Held-Karp oracle is bounded to at most 20 cities')
  }

  const suffixSize = instance.points.length - 1
  const subsetCount = 2 ** suffixSize
  const costs = new Float64Array(subsetCount * suffixSize)
  costs.fill(Number.POSITIVE_INFINITY)

  function offset(mask: number, last: number): number {
    return mask * suffixSize + last
  }

  for (let last = 0; last < suffixSize; last += 1) {
    costs[offset(1 << last, last)] = distance(instance, 0, last + 1)
  }

  for (let mask = 1; mask < subsetCount; mask += 1) {
    for (let last = 0; last < suffixSize; last += 1) {
      const lastBit = 1 << last

      if ((mask & lastBit) === 0) {
        continue
      }

      const previousMask = mask ^ lastBit

      if (previousMask === 0) {
        continue
      }

      let best = Number.POSITIVE_INFINITY

      for (let previous = 0; previous < suffixSize; previous += 1) {
        if ((previousMask & (1 << previous)) !== 0) {
          best = Math.min(best, costs[offset(previousMask, previous)] + distance(instance, previous + 1, last + 1))
        }
      }

      costs[offset(mask, last)] = best
    }
  }

  const fullMask = subsetCount - 1
  let optimum = Number.POSITIVE_INFINITY

  for (let last = 0; last < suffixSize; last += 1) {
    optimum = Math.min(optimum, costs[offset(fullMask, last)] + distance(instance, last + 1, 0))
  }

  return optimum
}

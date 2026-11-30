import type { Allocation, AllocationProblem, BitCount } from './problem'

/** Enumerate every width tuple. Return undefined if none fits, breaking loss ties by lower cost. */
export function exhaustiveAllocation(
  { layers, fixedBits }: AllocationProblem,
  budget: BitCount,
): Allocation | undefined {
  const indices = layers.map(() => 0)

  let best: Allocation | undefined

  for (;;) {
    let bits: number = fixedBits
    let loss = 0

    for (let i = 0; i < layers.length; i++) {
      const choice = layers[i][indices[i]]

      bits += choice.bits
      loss += choice.loss
    }

    if (bits <= budget && (!best || loss < best.loss || (loss === best.loss && bits < best.bits))) {
      best = { bits, loss, widths: layers.map((choices, i) => choices[indices[i]].width) }
    }

    let i = indices.length - 1

    while (i >= 0 && indices[i] + 1 === layers[i].length) {
      indices[i] = 0
      i--
    }

    if (i < 0) {
      return best
    }

    indices[i]++
  }
}

/** From the cheapest tuple, buy the feasible upgrade with the highest loss reduction per added bit. */
export function greedyAllocation({ layers, fixedBits }: AllocationProblem, budget: BitCount): Allocation | undefined {
  const selected = layers.map((choices) => choices[0])

  let bits = selected.reduce<number>((total, c) => total + c.bits, fixedBits)

  if (bits > budget) {
    return undefined
  }

  for (;;) {
    let bestLayer = -1
    let bestChoice = 0
    let bestRatio = -1

    for (const [i, choices] of layers.entries()) {
      const current = selected[i]

      for (const [j, option] of choices.entries()) {
        const extra = option.bits - current.bits

        if (!(extra > 0 && extra <= budget - bits && option.loss < current.loss)) {
          continue
        }

        const ratio = (current.loss - option.loss) / extra

        if (ratio > bestRatio) {
          bestRatio = ratio
          bestLayer = i
          bestChoice = j
        }
      }
    }

    if (bestLayer < 0) {
      return { bits, loss: selected.reduce((sum, c) => sum + c.loss, 0), widths: selected.map((c) => c.width) }
    }

    const next = layers[bestLayer][bestChoice]

    bits += next.bits - selected[bestLayer].bits
    selected[bestLayer] = next
  }
}

interface Path {
  readonly loss: number
  readonly width: number
  readonly previous?: Path
}

/** Keep the least loss at each reachable integer bit count. Return the minimum-loss feasible tuple, preferring lower cost on ties. */
export function dynamicAllocation({ layers, fixedBits }: AllocationProblem, budget: BitCount): Allocation | undefined {
  if (fixedBits > budget) {
    return undefined
  }

  let states = new Map<number, Path>([[fixedBits, { loss: 0, width: 0 }]])

  for (const choices of layers) {
    const next = new Map<number, Path>()

    for (const [bits, previous] of states) {
      for (const option of choices) {
        const cost = bits + option.bits

        if (cost > budget) {
          break
        }

        const loss = previous.loss + option.loss
        const incumbent = next.get(cost)

        if (!incumbent || loss < incumbent.loss) {
          next.set(cost, { loss, width: option.width, previous })
        }
      }
    }

    states = next
  }

  let best: Path | undefined
  let bestCost = 0

  for (const [cost, path] of states) {
    if (!best || path.loss < best.loss || (path.loss === best.loss && cost < bestCost)) {
      best = path
      bestCost = cost
    }
  }

  if (!best) {
    return undefined
  }

  const widths: number[] = []

  let index = layers.length

  for (let path = best; path.previous; path = path.previous) {
    widths[--index] = path.width
  }

  return { bits: bestCost, loss: best.loss, widths }
}

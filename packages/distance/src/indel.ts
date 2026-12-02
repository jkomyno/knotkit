/** Minimum insertions and deletions between two Unicode code-point sequences. */
export function indel(first: string, second: string): number {
  if (first === second) {
    return 0
  }

  const left = Array.from(first)
  const right = Array.from(second)
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left]

  if (shorter.length === 0) {
    return longer.length
  }

  // Two insert/delete scripts are optimal precisely when they keep a longest common subsequence.
  const shared = shorter.length <= 32 ? singleWordLcs(shorter, longer) : longerLcs(shorter, longer)

  return shorter.length + longer.length - 2 * shared
}

function singleWordLcs(shorter: readonly string[], longer: readonly string[]): number {
  const masks = new Map<string, number>()

  for (let index = 0; index < shorter.length; index += 1) {
    const point = shorter[index]

    masks.set(point, (masks.get(point) ?? 0) | (1 << index))
  }

  // A set bit marks an increase in the LCS length between neighboring prefixes.
  let row = 0

  for (const point of longer) {
    const candidates = row | (masks.get(point) ?? 0)

    row = candidates & ~(candidates - ((row << 1) | 1))
  }

  let length = 0

  while (row !== 0) {
    row &= row - 1
    length += 1
  }

  return length
}

function longerLcs(shorter: readonly string[], longer: readonly string[]): number {
  // Bound the per-symbol mask size. Very long inputs still use linear-space dynamic programming.
  if (shorter.length > 1024) {
    return rollingLcs(shorter, longer)
  }

  const wordCount = Math.ceil(shorter.length / 32)
  const masks = new Map<string, Uint32Array>()
  const row = new Uint32Array(wordCount)

  for (let index = 0; index < shorter.length; index += 1) {
    const point = shorter[index]

    let mask = masks.get(point)

    if (mask === undefined) {
      mask = new Uint32Array(wordCount)
      masks.set(point, mask)
    }

    mask[index >>> 5] |= 1 << (index & 31)
  }

  for (const point of longer) {
    const mask = masks.get(point)

    if (mask === undefined) {
      continue
    }

    let shiftCarry = 1
    let borrow = 0

    for (let word = 0; word < wordCount; word += 1) {
      const previous = row[word]
      const candidates = (previous | mask[word]) >>> 0
      const shifted = ((previous << 1) | shiftCarry) >>> 0
      const difference = candidates - shifted - borrow

      row[word] = candidates & ~difference
      shiftCarry = previous >>> 31
      borrow = difference < 0 ? 1 : 0
    }
  }

  let length = 0

  for (let word of row) {
    while (word !== 0) {
      word &= word - 1
      length += 1
    }
  }

  return length
}

function rollingLcs(shorter: readonly string[], longer: readonly string[]): number {
  const lengths = new Uint32Array(shorter.length + 1)

  for (const point of longer) {
    let diagonal = 0
    let left = 0

    for (let column = 1; column <= shorter.length; column += 1) {
      const above = lengths[column]

      left = point === shorter[column - 1] ? diagonal + 1 : Math.max(above, left)
      lengths[column] = left
      diagonal = above
    }
  }

  return lengths[shorter.length]
}

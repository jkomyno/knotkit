/**
 * Jaro–Winkler similarity in [0, 1] over Unicode code points, with a maximum four-point
 * prefix boost of 0.1 per common point when the Jaro score exceeds 0.7.
 */
export function jaroWinklerSimilarity(first: string, second: string): number {
  if (first === second) {
    return 1
  }

  if (first.length === 0 || second.length === 0) {
    return 0
  }

  const left = Array.from(first)
  const right = Array.from(second)
  // Use the same traversal in either argument order, even with repeated code points.
  const inOrder = left.length < right.length || (left.length === right.length && first < second)
  const [shorter, longer] = inOrder ? [left, right] : [right, left]
  const radius = Math.max(0, Math.floor(longer.length / 2) - 1)
  const shorterMatches = new Uint8Array(shorter.length)
  const longerMatches = new Uint8Array(longer.length)

  let commonPrefix = 0

  // Each shared prefix position matches itself because all earlier positions are already paired.
  while (commonPrefix < shorter.length && shorter[commonPrefix] === longer[commonPrefix]) {
    commonPrefix += 1
  }

  const matches =
    commonPrefix +
    (shorter.length - commonPrefix < 40
      ? matchWindows(shorter, longer, commonPrefix, radius, shorterMatches, longerMatches)
      : matchOccurrences(shorter, longer, commonPrefix, radius, shorterMatches, longerMatches))

  if (matches === 0) {
    return 0
  }

  let longerIndex = commonPrefix
  let outOfOrder = 0

  for (let i = commonPrefix; i < shorter.length; i += 1) {
    if (shorterMatches[i]) {
      while (!longerMatches[longerIndex]) {
        longerIndex += 1
      }

      outOfOrder += Number(shorter[i] !== longer[longerIndex])
      longerIndex += 1
    }
  }

  const jaro = (matches / shorter.length + matches / longer.length + 1 - outOfOrder / (2 * matches)) / 3

  if (commonPrefix === 0 || jaro < 0.7 - Number.EPSILON) {
    return jaro
  }

  // Resolve rounding at the strict 0.7 boundary using the exact integer ratio.
  const boost = jaro > 0.7 + Number.EPSILON || exceedsBoostThreshold(shorter.length, longer.length, matches, outOfOrder)

  return boost ? jaro + Math.min(4, commonPrefix) * 0.1 * (1 - jaro) : jaro
}

function exceedsBoostThreshold(shorter: number, longer: number, matchCount: number, mismatchCount: number): boolean {
  const first = BigInt(shorter)
  const second = BigInt(longer)
  const matches = BigInt(matchCount)
  const mismatches = BigInt(mismatchCount)

  return 10n * matches * matches * (first + second) > (11n * matches + 5n * mismatches) * first * second
}

function matchWindows(
  shorter: readonly string[],
  longer: readonly string[],
  start: number,
  radius: number,
  shorterMatches: Uint8Array,
  longerMatches: Uint8Array,
): number {
  let matches = 0

  for (let i = start; i < shorter.length; i += 1) {
    const point = shorter[i]
    const end = Math.min(i + radius + 1, longer.length)

    for (let j = Math.max(start, i - radius); j < end; j += 1) {
      if (!longerMatches[j] && point === longer[j]) {
        shorterMatches[i] = 1
        longerMatches[j] = 1
        matches += 1
        break
      }
    }
  }

  return matches
}

function matchOccurrences(
  shorter: readonly string[],
  longer: readonly string[],
  start: number,
  radius: number,
  shorterMatches: Uint8Array,
  longerMatches: Uint8Array,
): number {
  const positions = new Map<string, { readonly indices: number[]; next: number }>()

  for (let index = start; index < longer.length; index += 1) {
    const point = longer[index]
    const occurrences = positions.get(point)

    if (occurrences === undefined) {
      positions.set(point, { indices: [index], next: 0 })
    } else {
      occurrences.indices.push(index)
    }
  }

  let matches = 0

  for (let i = start; i < shorter.length; i += 1) {
    const occurrences = positions.get(shorter[i])

    if (occurrences === undefined) {
      continue
    }

    const { indices } = occurrences

    let next = occurrences.next

    // Future windows only move right, so expired positions can be skipped permanently.
    while (next < indices.length && indices[next] < i - radius) {
      next += 1
    }

    if (next < indices.length && indices[next] <= i + radius) {
      shorterMatches[i] = 1
      longerMatches[indices[next]] = 1
      matches += 1
      next += 1
    }

    occurrences.next = next
  }

  return matches
}

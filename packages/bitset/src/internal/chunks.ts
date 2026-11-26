/**
 * The chunk model every layout shares.
 *
 * A Roaring bitset is defined by its chunking, so the chunk is the package's
 * real unit of work: cross-layout algebra, the factory copy path, and
 * serialization all walk the same `ChunkSource`. A layout decides how to store a
 * chunk and nothing else; it never decides what a chunk *means*.
 */

/** Bits in one chunk key and in one chunk: ids are `key * 2 ** 16 + low`. */
export const CHUNK_BITS: number = 16

/** Ids in one chunk. */
export const CHUNK_SIZE: number = 1 << CHUNK_BITS

/** 32-bit words in a chunk bitmap, which is therefore 8 KB. */
export const CHUNK_WORDS: number = CHUNK_SIZE >>> 5

/** The largest cardinality a sorted-array container holds; above it a chunk is a bitmap. */
export const ARRAY_CONTAINER_MAX: number = 4096

/** A chunk held as a bitmap, which every `dense` chunk view is. */
export interface BitmapChunk {
  readonly form: 'bitmap'
  /** Words from low id 0 upward. A short tail chunk may hold fewer than {@link CHUNK_WORDS}. */
  readonly words: Uint32Array
  /** Number of set bits in {@link words}. */
  readonly cardinality: number
}

/** A chunk held as a sorted array of low ids, ascending and duplicate-free. */
export interface ArrayChunk {
  readonly form: 'array'
  readonly lows: Uint16Array
  /** Number of entries in {@link lows}. */
  readonly cardinality: number
}

/** One chunk of a bitset, in whichever form its layout stores it. */
export type ChunkView = BitmapChunk | ArrayChunk

/** A layout's chunks, read-only, ascending by key. Empty chunks are skipped, not reported. */
export interface ChunkSource {
  /** Number of chunks the layout currently spans, including any that are empty. */
  readonly chunkCount: number
  /** The chunk key at `index`, in `0 … 2 ** 16 - 1`. */
  readonly keyAt: (index: number) => number
  /** The chunk at `index`; callers skip it when `cardinality === 0`. */
  readonly viewAt: (index: number) => ChunkView
}

/** One non-empty chunk reached while walking a source. */
export interface ChunkCursor {
  readonly index: number
  readonly key: number
  readonly view: ChunkView
}

/** The population count of one 32-bit word. */
export function popcount32(word: number): number {
  let value = word - ((word >>> 1) & 0x5555_5555)
  value = (value & 0x3333_3333) + ((value >>> 2) & 0x3333_3333)
  value = (value + (value >>> 4)) & 0x0f0f_0f0f
  return (value * 0x0101_0101) >>> 24
}

/** The population count of a word run. */
export function countWords(words: Uint32Array): number {
  let total = 0

  for (let index = 0; index < words.length; index += 1) {
    total += popcount32(words[index])
  }

  return total
}

/** The cardinality of one chunk view, whichever form it holds. */
export function countView(view: ChunkView): number {
  return view.cardinality
}

/**
 * The next non-empty chunk at or after `from`, so a walk never has to know
 * whether a layout materializes empty chunks (`dense` does, `roaring` does not).
 */
export function nextChunk(source: ChunkSource, from: number): ChunkCursor | undefined {
  for (let index = from; index < source.chunkCount; index += 1) {
    const view = source.viewAt(index)

    if (view.cardinality !== 0) {
      return { index, key: source.keyAt(index), view }
    }
  }

  return undefined
}

/** Whether a chunk view holds `low`. */
export function viewHasLow(view: ChunkView, low: number): boolean {
  if (view.form === 'array') {
    let lo = 0
    let hi = view.cardinality - 1

    while (lo <= hi) {
      const mid = (lo + hi) >>> 1
      const value = view.lows[mid]

      if (value === low) {
        return true
      }

      if (value < low) {
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }

    return false
  }

  const word = low >>> 5

  return word < view.words.length && (view.words[word] & (1 << (low & 31))) !== 0
}

/** The `rank`-th stored low of one chunk, zero-based ascending. */
export function viewLowAt(view: ChunkView, rank: number): number {
  if (view.form === 'array') {
    return view.lows[rank]
  }

  let remaining = rank

  for (let word = 0; word < view.words.length; word += 1) {
    const bits = popcount32(view.words[word])

    if (remaining < bits) {
      return (word << 5) + selectBit(view.words[word], remaining)
    }

    remaining -= bits
  }

  return -1
}

/** The number of stored lows at or below `low`. */
export function viewRank(view: ChunkView, low: number): number {
  if (view.form === 'array') {
    let lo = 0
    let hi = view.cardinality

    while (lo < hi) {
      const mid = (lo + hi) >>> 1

      if (view.lows[mid] <= low) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }

    return lo
  }

  const word = low >>> 5
  const bounded = Math.min(word, view.words.length)

  let total = 0

  for (let index = 0; index < bounded; index += 1) {
    total += popcount32(view.words[index])
  }

  if (word >= view.words.length) {
    return total
  }

  return total + popcount32(view.words[word] & (0xffff_ffff >>> (31 - (low & 31))))
}

/** The smallest stored low at or above `low`, or `undefined`. */
export function viewCeiling(view: ChunkView, low: number): number | undefined {
  if (view.form === 'array') {
    let lo = 0
    let hi = view.cardinality

    while (lo < hi) {
      const mid = (lo + hi) >>> 1

      if (view.lows[mid] < low) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }

    return lo < view.cardinality ? view.lows[lo] : undefined
  }

  let word = low >>> 5

  if (word >= view.words.length) {
    return undefined
  }

  const startBit = low & 31

  let bits = view.words[word] & (0xffff_ffff << startBit)

  while (bits === 0) {
    word += 1

    if (word >= view.words.length) {
      return undefined
    }

    bits = view.words[word]
  }

  return (word << 5) + trailingZeros(bits)
}

/** Visit every stored low of one chunk in ascending order. */
export function forEachViewLow(view: ChunkView, visit: (low: number) => void): void {
  if (view.form === 'array') {
    for (let index = 0; index < view.cardinality; index += 1) {
      visit(view.lows[index])
    }

    return
  }

  for (let word = 0; word < view.words.length; word += 1) {
    let bits = view.words[word]

    while (bits !== 0) {
      visit((word << 5) + trailingZeros(bits))
      bits &= bits - 1
    }
  }
}

/** The number of ids two chunks share. */
export function viewsIntersectionSize(left: ChunkView, right: ChunkView): number {
  if (left.form === 'bitmap' && right.form === 'bitmap') {
    const shared = Math.min(left.words.length, right.words.length)

    let total = 0

    for (let index = 0; index < shared; index += 1) {
      total += popcount32(left.words[index] & right.words[index])
    }

    return total
  }

  if (left.form === 'array' && right.form === 'array') {
    return arraysIntersectionSize(left, right)
  }

  if (left.form === 'bitmap' && right.form === 'array') {
    return countArrayInBitmap(right, left)
  }

  if (left.form === 'array' && right.form === 'bitmap') {
    return countArrayInBitmap(left, right)
  }

  return 0
}

/** Whether two chunks share any id, stopping at the first one they do. */
export function viewsIntersect(left: ChunkView, right: ChunkView): boolean {
  if (left.form === 'bitmap' && right.form === 'bitmap') {
    const shared = Math.min(left.words.length, right.words.length)

    for (let index = 0; index < shared; index += 1) {
      if ((left.words[index] & right.words[index]) !== 0) {
        return true
      }
    }

    return false
  }

  if (left.form === 'array' && right.form === 'array') {
    let a = 0
    let b = 0

    while (a < left.cardinality && b < right.cardinality) {
      const leftLow = left.lows[a]
      const rightLow = right.lows[b]

      if (leftLow === rightLow) {
        return true
      }

      if (leftLow < rightLow) {
        a += 1
      } else {
        b += 1
      }
    }

    return false
  }

  if (left.form === 'array' && right.form === 'bitmap') {
    return arrayIntersectsBitmap(left, right)
  }

  if (left.form === 'bitmap' && right.form === 'array') {
    return arrayIntersectsBitmap(right, left)
  }

  return false
}

/** Whether every id of `view` is in `superset`, whose cardinality is not smaller. */
export function viewIsSubsetOf(view: ChunkView, superset: ChunkView): boolean {
  if (view.cardinality > superset.cardinality) {
    return false
  }

  if (view.cardinality === 0) {
    return true
  }

  if (view.form === 'bitmap' && superset.form === 'bitmap') {
    const shared = Math.min(view.words.length, superset.words.length)

    for (let index = 0; index < shared; index += 1) {
      if ((view.words[index] & ~superset.words[index]) !== 0) {
        return false
      }
    }

    for (let index = shared; index < view.words.length; index += 1) {
      if (view.words[index] !== 0) {
        return false
      }
    }

    return true
  }

  if (view.form === 'array' && superset.form === 'array') {
    let a = 0
    let b = 0

    while (a < view.cardinality) {
      if (b >= superset.cardinality) {
        return false
      }

      const leftLow = view.lows[a]
      const rightLow = superset.lows[b]

      if (leftLow === rightLow) {
        a += 1
        b += 1
      } else if (leftLow > rightLow) {
        b += 1
      } else {
        return false
      }
    }

    return true
  }

  if (view.form === 'array') {
    for (let index = 0; index < view.cardinality; index += 1) {
      if (!viewHasLow(superset, view.lows[index])) {
        return false
      }
    }

    return true
  }

  // A bitmap subset of an array container: both cardinalities are at most
  // ARRAY_CONTAINER_MAX, so counting the array's ids that the bitmap holds is
  // exact rather than an O(CHUNK_SIZE) scan.
  if (superset.form !== 'array') {
    return false
  }

  let found = 0

  for (let index = 0; index < superset.cardinality; index += 1) {
    if (viewHasLow(view, superset.lows[index])) {
      found += 1
    }
  }

  return found === view.cardinality
}

/** Whether two chunks hold exactly the same ids. */
export function viewsEqual(left: ChunkView, right: ChunkView): boolean {
  if (left.cardinality !== right.cardinality) {
    return false
  }

  if (left.form === 'bitmap' && right.form === 'bitmap') {
    const shared = Math.min(left.words.length, right.words.length)

    for (let index = 0; index < shared; index += 1) {
      if (left.words[index] !== right.words[index]) {
        return false
      }
    }

    for (let index = shared; index < left.words.length; index += 1) {
      if (left.words[index] !== 0) {
        return false
      }
    }

    for (let index = shared; index < right.words.length; index += 1) {
      if (right.words[index] !== 0) {
        return false
      }
    }

    return true
  }

  if (left.form === 'array' && right.form === 'array') {
    for (let index = 0; index < left.cardinality; index += 1) {
      if (left.lows[index] !== right.lows[index]) {
        return false
      }
    }

    return true
  }

  if (left.form === 'array') {
    return viewIsSubsetOf(left, right)
  }

  return viewIsSubsetOf(right, left)
}

/** The number of ids two bitsets share, walking both chunk lists once. */
export function sourcesIntersectionSize(left: ChunkSource, right: ChunkSource): number {
  let total = 0
  let a = nextChunk(left, 0)
  let b = nextChunk(right, 0)

  while (a !== undefined && b !== undefined) {
    if (a.key === b.key) {
      total += viewsIntersectionSize(a.view, b.view)
      a = nextChunk(left, a.index + 1)
      b = nextChunk(right, b.index + 1)
    } else if (a.key < b.key) {
      a = nextChunk(left, a.index + 1)
    } else {
      b = nextChunk(right, b.index + 1)
    }
  }

  return total
}

/** Whether two bitsets share no id, stopping at the first shared chunk. */
export function sourcesAreDisjoint(left: ChunkSource, right: ChunkSource): boolean {
  let a = nextChunk(left, 0)
  let b = nextChunk(right, 0)

  while (a !== undefined && b !== undefined) {
    if (a.key === b.key) {
      if (viewsIntersect(a.view, b.view)) {
        return false
      }

      a = nextChunk(left, a.index + 1)
      b = nextChunk(right, b.index + 1)
    } else if (a.key < b.key) {
      a = nextChunk(left, a.index + 1)
    } else {
      b = nextChunk(right, b.index + 1)
    }
  }

  return true
}

/** Whether every id of `subset` is in `superset`, walking both chunk lists once. */
export function sourceIsSubsetOf(subset: ChunkSource, superset: ChunkSource): boolean {
  let a = nextChunk(subset, 0)
  let b = nextChunk(superset, 0)

  while (a !== undefined) {
    while (b !== undefined && b.key < a.key) {
      b = nextChunk(superset, b.index + 1)
    }

    if (b === undefined || b.key !== a.key || !viewIsSubsetOf(a.view, b.view)) {
      return false
    }

    a = nextChunk(subset, a.index + 1)
    b = nextChunk(superset, b.index + 1)
  }

  return true
}

/** Whether two bitsets hold exactly the same ids. */
export function sourcesEqual(left: ChunkSource, right: ChunkSource): boolean {
  let a = nextChunk(left, 0)
  let b = nextChunk(right, 0)

  while (a !== undefined && b !== undefined) {
    if (a.key !== b.key || !viewsEqual(a.view, b.view)) {
      return false
    }

    a = nextChunk(left, a.index + 1)
    b = nextChunk(right, b.index + 1)
  }

  return a === undefined && b === undefined
}

/**
 * The canonical serialized form of a chunk: an array container at
 * {@link ARRAY_CONTAINER_MAX} ids or fewer, a full {@link CHUNK_WORDS}-word
 * bitmap above it, so the form always follows from the cardinality.
 */
export function canonicalChunk(view: ChunkView): ChunkView {
  if (view.cardinality === 0) {
    return view
  }

  if (view.cardinality <= ARRAY_CONTAINER_MAX) {
    if (view.form === 'array') {
      return view
    }

    const lows = new Uint16Array(view.cardinality)

    let next = 0
    forEachViewLow(view, (low) => {
      lows[next] = low
      next += 1
    })
    return { form: 'array', lows, cardinality: view.cardinality }
  }

  if (view.form === 'bitmap') {
    const words = new Uint32Array(CHUNK_WORDS)

    words.set(view.words)
    return { form: 'bitmap', words, cardinality: view.cardinality }
  }

  const words = new Uint32Array(CHUNK_WORDS)

  for (let index = 0; index < view.cardinality; index += 1) {
    const low = view.lows[index]

    words[low >>> 5] |= 1 << (low & 31)
  }

  return { form: 'bitmap', words, cardinality: view.cardinality }
}

/** Index of the `rank`-th set bit of one word, zero-based from the least significant bit. */
export function selectBit(word: number, rank: number): number {
  let remaining = rank
  let bits = word

  while (remaining > 0) {
    bits &= bits - 1
    remaining -= 1
  }

  return trailingZeros(bits)
}

/** Index of the least significant set bit; `bits` must be non-zero. */
export function trailingZeros(bits: number): number {
  return 31 - Math.clz32(bits & -bits)
}

/** The low id at which a chunk key starts. */
export function keyStart(key: number): number {
  return key * CHUNK_SIZE
}

/**
 * The chunk key an id belongs to.
 *
 * `>>>` reads its operand as an unsigned 32-bit integer, which is exactly the id
 * domain, so a shift replaces a floating-point division on the hottest path.
 * Callers pass validated ids only.
 */
export function idKey(id: number): number {
  return id >>> CHUNK_BITS
}

/** The low part of an id inside its chunk. */
export function idLow(id: number): number {
  return id & (CHUNK_SIZE - 1)
}

/** Index of the most significant set bit; `bits` must be non-zero. */
export function highestBit(bits: number): number {
  return 31 - Math.clz32(bits)
}

/**
 * A chunk source over a run of ids: sorted and deduplicated in place, then cut
 * into one array view per chunk key.
 *
 * This is how a generic operand reaches the same chunk-wise algebra a `Bitset`
 * operand does, so `addAll`, `deleteAll`, and `retainAll` over an array cost a
 * sort plus one merge per touched chunk instead of one container write per id.
 *
 * @param ids - Validated ids; reordered by this call.
 */
export function idRunSource(ids: Uint32Array): ChunkSource {
  // Ascending input, the common case for ids read from storage, skips the sort.
  let ascending = true

  for (let index = 1; index < ids.length && ascending; index += 1) {
    ascending = ids[index - 1] <= ids[index]
  }

  if (!ascending) {
    ids.sort()
  }

  let length = 0

  for (let index = 0; index < ids.length; index += 1) {
    if (length === 0 || ids[index] !== ids[length - 1]) {
      ids[length] = ids[index]
      length += 1
    }
  }

  const lows = new Uint16Array(length)
  const keys: number[] = []
  const starts: number[] = []

  for (let index = 0; index < length; index += 1) {
    const key = idKey(ids[index])

    lows[index] = idLow(ids[index])

    if (keys.length === 0 || keys[keys.length - 1] !== key) {
      keys.push(key)
      starts.push(index)
    }
  }

  starts.push(length)

  return {
    chunkCount: keys.length,
    keyAt: (index: number) => keys[index],
    viewAt: (index: number): ChunkView => {
      const start = starts[index]
      const end = starts[index + 1]

      return { form: 'array', lows: lows.subarray(start, end), cardinality: end - start }
    },
  }
}

/**
 * Visit every non-empty chunk of a source in ascending key order, summing what
 * each visit returns. Every chunk-wise bulk write is this loop over a different
 * per-chunk operation.
 */
export function foldChunks(source: ChunkSource, visit: (key: number, view: ChunkView) => number): number {
  let total = 0
  let cursor = nextChunk(source, 0)

  while (cursor !== undefined) {
    total += visit(cursor.key, cursor.view)
    cursor = nextChunk(source, cursor.index + 1)
  }

  return total
}

function arrayIntersectsBitmap(array: ArrayChunk, bitmap: BitmapChunk): boolean {
  for (let index = 0; index < array.cardinality; index += 1) {
    if (viewHasLow(bitmap, array.lows[index])) {
      return true
    }
  }

  return false
}

function arraysIntersectionSize(left: ArrayChunk, right: ArrayChunk): number {
  let total = 0
  let a = 0
  let b = 0

  while (a < left.cardinality && b < right.cardinality) {
    const leftLow = left.lows[a]
    const rightLow = right.lows[b]

    if (leftLow === rightLow) {
      total += 1
      a += 1
      b += 1
    } else if (leftLow < rightLow) {
      a += 1
    } else {
      b += 1
    }
  }

  return total
}

function countArrayInBitmap(array: ArrayChunk, bitmap: BitmapChunk): number {
  let total = 0

  for (let index = 0; index < array.cardinality; index += 1) {
    if (viewHasLow(bitmap, array.lows[index])) {
      total += 1
    }
  }

  return total
}

import { splitmix32 } from 'knotkit/prng'

export type Trace = readonly number[]

export interface ReadThroughTarget {
  readonly get: (key: number) => number | undefined
  readonly set: (key: number, value: number) => unknown
}

export function replay(target: ReadThroughTarget, trace: Trace): number {
  let hits = 0

  for (const key of trace) {
    if (target.get(key) === undefined) {
      target.set(key, key)
    } else {
      hits += 1
    }
  }

  return hits
}

export interface ZipfTraceOptions {
  readonly keys: number
  readonly exponent: number
  readonly length: number
  readonly seed: number
}

export function zipfTrace({ keys, exponent, length, seed }: ZipfTraceOptions): Trace {
  const cumulative = new Float64Array(keys)

  let total = 0

  for (let key = 0; key < keys; key += 1) {
    total += 1 / (key + 1) ** exponent
    cumulative[key] = total
  }

  const random = splitmix32(seed)
  const trace: number[] = []

  for (let request = 0; request < length; request += 1) {
    const target = random() * total

    let low = 0
    let high = keys - 1

    while (low < high) {
      const middle = (low + high) >>> 1

      if (cumulative[middle] > target) {
        high = middle
      } else {
        low = middle + 1
      }
    }

    trace.push(low)
  }

  return trace
}

export interface ScanTraceOptions {
  readonly hotKeys: number
  readonly warmRounds: number
  readonly scanLength: number
}

export function scanTrace({ hotKeys, warmRounds, scanLength }: ScanTraceOptions): Trace {
  const trace: number[] = []

  for (let round = 0; round < warmRounds; round += 1) {
    for (let key = 0; key < hotKeys; key += 1) {
      trace.push(key)
    }
  }

  for (let offset = 0; offset < scanLength; offset += 1) {
    trace.push(hotKeys + offset)
  }

  return trace
}

export interface OneHitTraceOptions {
  readonly hotKeys: number
  readonly hotShare: number
  readonly length: number
  readonly seed: number
}

export function oneHitTrace({ hotKeys, hotShare, length, seed }: OneHitTraceOptions): Trace {
  const random = splitmix32(seed)
  const trace: number[] = []

  let nextOneHit = hotKeys

  for (let request = 0; request < length; request += 1) {
    if (random() < hotShare) {
      trace.push(Math.floor(random() * hotKeys))
    } else {
      trace.push(nextOneHit)
      nextOneHit += 1
    }
  }

  return trace
}

import type { MinimumScan } from './sliding-window-minimum'

/** Maintain the monotonic queue of candidate positions in a fixed-width Int32Array ring. */
export const monotonicRingMinima: MinimumScan = (values, width, compare, visit) => {
  if (width > values.length) {
    return
  }

  const ring = new Int32Array(width)

  let head = 0
  let tail = 0
  let size = 0
  let previous = -1

  for (let index = 0; index < values.length; index++) {
    if (size > 0 && ring[head] >>> 0 === index - width) {
      head = head + 1 === width ? 0 : head + 1
      size--
    }

    while (size > 0) {
      const back = tail === 0 ? width - 1 : tail - 1

      if (compare(values[index], values[ring[back] >>> 0]) >= 0) {
        break
      }

      tail = back
      size--
    }

    ring[tail] = index
    tail = tail + 1 === width ? 0 : tail + 1
    size++

    if (index >= width - 1) {
      const minimum = ring[head] >>> 0

      if (minimum !== previous) {
        visit(values[minimum], minimum)
        previous = minimum
      }
    }
  }
}

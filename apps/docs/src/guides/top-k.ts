import { minBinaryHeap, numberOrder } from 'knotkit/heap'

const k = 3
const largest = minBinaryHeap(numberOrder)

for (const latency of [120, 45, 300, 87, 210, 95, 410]) {
  if (largest.size < k) {
    largest.push(latency)
  } else if (latency > largest.peek()) {
    largest.replaceRoot(latency)
  }
}

const top: number[] = []

while (largest.size > 0) {
  top.push(largest.pop())
}

top // [210, 300, 410]

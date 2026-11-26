import { float64ArrayDeque } from 'knotkit/deque'

const window = float64ArrayDeque({ capacity: 3 })
let sum = 0

function observe(value: number): number {
  sum += value
  const evicted = window.pushBack(value) // undefined until the window is full

  if (evicted !== undefined) {
    sum -= evicted
  }

  return sum / window.size
}

observe(10) // 10
observe(20) // 15
observe(30) // 20
observe(40) // 30, after 10 left the window

import { minPriorityQueue, numberOrder } from 'knotkit/heap'

// [priority, task]: the lowest priority runs first.
const queue = minPriorityQueue(numberOrder, [
  [5, 'render'],
  [1, 'parse'],
  [3, 'layout'],
])

queue.updateKey(0, 'layout') // a user is now waiting on layout

queue.pop() // 'layout'
queue.pop() // 'parse'
queue.size // 1

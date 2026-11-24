import { minPriorityQueue, numberOrder } from 'knotkit/heap'
import { splitmix32 } from 'knotkit/prng'
import { shuffled } from 'knotkit/sampling'

// 10,000 queued tasks, handed to the queue in shuffled order.
const tasks: [number, string][] = Array.from({ length: 10_000 }, (_, index) => [(index % 100) + 1, `task-${index}`])
const queue = minPriorityQueue(numberOrder, shuffled(splitmix32(2026), tasks))

// Key 0 is lower than every queued key, so this task is next out.
queue.updateKey(0, 'task-7777') // a user is now waiting on task 7777

queue.size // 10000
queue.pop() // 'task-7777'
queue.size // 9999

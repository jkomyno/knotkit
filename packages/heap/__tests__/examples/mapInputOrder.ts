import { mapInputOrder, minBinaryHeap, numberOrder } from 'knotkit/heap'

interface Task {
  readonly name: string
  readonly priority: number
}

/** Order records by one field: compare tasks by `priority` without writing a comparator. */
export default function example(): string[] {
  const byPriority = mapInputOrder(numberOrder, (task: Task) => task.priority)
  const tasks = minBinaryHeap(byPriority, [
    { name: 'deploy', priority: 3 },
    { name: 'page', priority: 1 },
    { name: 'review', priority: 2 },
  ])

  return [tasks.pop().name, tasks.pop().name, tasks.pop().name]
}

import { arrayDeque } from 'knotkit/deque'

/** A first-in first-out work queue: push at the back, pop at the front. */
export default function example(): string[] {
  const frontier = arrayDeque({ items: ['parse', 'layout'] })

  frontier.pushBack('render')
  return [frontier.popFront(), frontier.popFront(), frontier.popFront()]
}

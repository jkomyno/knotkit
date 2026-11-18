import type { Deque } from '@knotkit/deque'

/** Create an empty deque of candidate positions for one scan. */
export type PositionDequeFactory = () => Pick<
  Deque<number>,
  'size' | 'pushBack' | 'popBack' | 'peekBack' | 'popFront' | 'peekFront'
>

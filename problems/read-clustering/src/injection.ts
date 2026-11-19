import type { Deque } from '@knotkit/deque'
import type { MinimizerIndex } from './minimizer-index'

/**
 * Create an empty minimizer index for one clustering run.
 *
 * A factory rather than an index, because every run starts from no representatives and a benchmark times the growth.
 * This module declares the contracts only and imports nothing concrete.
 */
export type MinimizerIndexFactory = () => MinimizerIndex

/** Create an empty deque of candidate k-mer offsets for one minimizer scan. */
export type MinimizerWindowFactory = () => Pick<
  Deque<number>,
  'size' | 'pushBack' | 'popBack' | 'peekBack' | 'popFront' | 'peekFront'
>

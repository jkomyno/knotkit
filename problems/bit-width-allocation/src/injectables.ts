import type { Allocator } from './injection'
import { dynamicAllocation, exhaustiveAllocation, greedyAllocation } from './solvers'

export const ALLOCATORS: Readonly<
  Record<'exhaustiveAllocation' | 'greedyAllocation' | 'dynamicAllocation', Allocator>
> = Object.freeze({
  exhaustiveAllocation,
  greedyAllocation,
  dynamicAllocation,
})

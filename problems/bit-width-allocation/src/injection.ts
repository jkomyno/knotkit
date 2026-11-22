import type { Allocation, AllocationProblem, BitCount } from './problem'

export type Allocator = (problem: AllocationProblem, budget: BitCount) => Allocation | undefined

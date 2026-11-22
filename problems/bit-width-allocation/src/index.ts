export {
  BIT_WIDTH_ALLOCATION_ERROR_CODES,
  BIT_WIDTH_ALLOCATION_INVALID_INPUT_ERROR_CODES,
  BitWidthAllocationInvalidInputError,
  type BitWidthAllocationErrorCode,
  type BitWidthAllocationInvalidInputErrorCode,
} from './errors'
export { ALLOCATORS } from './injectables'
export type { Allocator } from './injection'
export {
  BitCount,
  allocationProblem,
  type Allocation,
  type AllocationProblem,
  type Layer,
  type WidthOption,
} from './problem'
export { dynamicAllocation, exhaustiveAllocation, greedyAllocation } from './solvers'

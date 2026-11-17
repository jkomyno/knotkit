// Violates `knotkit/banned-member`: nine banned spellings of settled verbs.
export interface Example {
  readonly isEmpty: () => boolean
  readonly toArray: () => number[]
  readonly decreaseKey: () => void
  readonly removed: (key: string) => void
  readonly shift: () => number
  readonly unshift: (value: number) => void
  readonly unionWith: (other: unknown) => void
  readonly select: (index: number) => number
  readonly toggle: (value: number) => void
}

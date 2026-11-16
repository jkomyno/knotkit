// Violates `knotkit/banned-member`: four banned spellings of settled verbs.
export interface Example {
  readonly isEmpty: () => boolean
  readonly toArray: () => number[]
  readonly decreaseKey: () => void
  readonly removed: (key: string) => void
}

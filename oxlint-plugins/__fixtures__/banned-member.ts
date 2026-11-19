// Violates `knotkit/banned-member` with abbreviations and displaced spellings.
export interface Example {
  readonly isEmpty: () => boolean
  readonly toArray: () => number[]
  readonly decreaseKey: () => void
  readonly removed: (key: string) => void
  readonly shift: () => number
  readonly unshift: (value: number) => void
  readonly unionWith: (other: unknown) => void
  readonly select: (index: number) => number
  readonly flip: (value: number) => void
  readonly rvs: () => number
  readonly variate: () => number
  readonly pmf: (value: number) => number
  readonly pdf: (value: number) => number
  readonly cdf: (value: number) => number
  readonly sf: (value: number) => number
  readonly ppf: (value: number) => number
  readonly isf: (value: number) => number
}

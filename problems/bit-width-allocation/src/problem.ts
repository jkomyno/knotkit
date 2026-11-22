import { BitWidthAllocationInvalidInputError } from './errors'

declare const bitCountBrand: unique symbol

// oxlint-disable-next-line no-redeclare -- The type and its constructor share one public name.
export type BitCount = number & { readonly [bitCountBrand]: true }

/** @throws {BitWidthAllocationInvalidInputError} INVALID_BIT_COUNT unless bits is a nonnegative safe integer. */
function make(bits: number): BitCount {
  if (!Number.isSafeInteger(bits) || bits < 0) {
    throw new BitWidthAllocationInvalidInputError('INVALID_BIT_COUNT', 'Bit count must be a nonnegative safe integer.')
  }
  return bits as BitCount
}
export const BitCount: { readonly make: typeof make } = Object.freeze({ make })

export interface WidthOption {
  readonly width: number
  readonly loss: number
}
export interface Layer {
  readonly parameters: number
  readonly options: readonly WidthOption[]
}

interface Choice extends WidthOption {
  readonly bits: number
}

const preparedProblem: unique symbol = Symbol('allocationProblem')

export interface AllocationProblem {
  readonly [preparedProblem]: true
  readonly layers: readonly (readonly Choice[])[]
  readonly fixedBits: BitCount
}

/**
 * Snapshot each layer's width choices in ascending width order and price them in bits.
 * @throws {BitWidthAllocationInvalidInputError} INVALID_LAYER for invalid parameter counts, widths, costs or losses.
 */
export function allocationProblem(layers: readonly Layer[], fixedBits: BitCount): AllocationProblem {
  let maximumLoss = 0
  const prepared = layers.map(({ parameters, options }) => {
    if (!Number.isSafeInteger(parameters) || parameters < 1 || options.length === 0) {
      throw new BitWidthAllocationInvalidInputError(
        'INVALID_LAYER',
        'Each layer needs parameters and at least one width.',
      )
    }
    const widths = new Set<number>()
    let worstLoss = 0
    const choices = options.map(({ width, loss }) => {
      const bits = parameters * width
      if (
        !Number.isSafeInteger(width) ||
        width < 1 ||
        !Number.isSafeInteger(bits) ||
        widths.has(width) ||
        !Number.isFinite(loss) ||
        loss < 0
      ) {
        throw new BitWidthAllocationInvalidInputError(
          'INVALID_LAYER',
          'Widths must be distinct positive integers with safe bit costs and finite nonnegative losses.',
        )
      }
      widths.add(width)
      worstLoss = Math.max(worstLoss, loss)
      return Object.freeze({ width, loss, bits })
    })
    maximumLoss += worstLoss
    return Object.freeze(choices.toSorted((a, b) => a.width - b.width))
  })
  if (!Number.isFinite(maximumLoss)) {
    throw new BitWidthAllocationInvalidInputError('INVALID_LAYER', 'Summed predicted loss must be finite.')
  }
  return Object.freeze({ [preparedProblem]: true as const, layers: Object.freeze(prepared), fixedBits })
}

export interface Allocation {
  readonly widths: readonly number[]
  readonly bits: number
  readonly loss: number
}

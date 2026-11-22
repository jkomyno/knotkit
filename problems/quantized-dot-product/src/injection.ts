import type { PackedWeights } from './quantized-dot-product'

export type DotProduct = (weights: PackedWeights, input: Float32Array) => number

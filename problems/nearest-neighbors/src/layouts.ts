import { invertedFileFlat, invertedFileFlatClustered } from './inverted-file-flat'
import { invertedFileProductQuantization } from './inverted-file-product-quantization'

export const NEAREST_NEIGHBOR_KINDS: readonly [
  'inverted-file-flat',
  'inverted-file-flat-clustered',
  'inverted-file-product-quantization',
] = Object.freeze(['inverted-file-flat', 'inverted-file-flat-clustered', 'inverted-file-product-quantization'])

export type NearestNeighborKind = (typeof NEAREST_NEIGHBOR_KINDS)[number]

export const __NEAREST_NEIGHBOR_LAYOUTS: {
  readonly 'inverted-file-flat': typeof invertedFileFlat
  readonly 'inverted-file-flat-clustered': typeof invertedFileFlatClustered
  readonly 'inverted-file-product-quantization': typeof invertedFileProductQuantization
} = Object.freeze({
  'inverted-file-flat': invertedFileFlat,
  'inverted-file-flat-clustered': invertedFileFlatClustered,
  'inverted-file-product-quantization': invertedFileProductQuantization,
} as const satisfies Record<NearestNeighborKind, unknown>)

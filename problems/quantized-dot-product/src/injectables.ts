import { expandedDot, groupedDot, scalarDot } from './quantized-dot-product'
import type { DotProduct } from './injection'

export const DOT_PRODUCTS: Readonly<Record<'expandedDot' | 'scalarDot' | 'groupedDot', DotProduct>> = Object.freeze({
  expandedDot,
  scalarDot,
  groupedDot,
})

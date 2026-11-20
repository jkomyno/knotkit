import { indexedSkipListOrderedMap } from './indexed-skip-list-ordered-map'

export { indexedSkipListOrderedMap }
export { ORDERED_MAP_KINDS, type OrderedMap, type OrderedMapKind } from './ordered-map'
export {
  ORDERED_MAP_ERROR_CODES,
  ORDERED_MAP_INVALID_INPUT_ERROR_CODES,
  OrderedMapInvalidInputError,
  type OrderedMapErrorCode,
  type OrderedMapInvalidInputErrorCode,
} from './errors'

export const __ORDERED_MAP_LAYOUTS: Readonly<{ 'indexed-skip-list': typeof indexedSkipListOrderedMap }> = Object.freeze(
  {
    'indexed-skip-list': indexedSkipListOrderedMap,
  },
)

import { commonPrefixLength, encodeStringKey } from 'knotkit/key-encoding'

/** Shared leading bytes of two encoded keys, the length a prefix-compressed block stores once. */
export default function example(): number {
  return commonPrefixLength(encodeStringKey('user:alice'), encodeStringKey('user:alan'))
}

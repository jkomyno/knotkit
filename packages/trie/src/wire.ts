export type {
  DeserializeSegmentedTrieJsonOptions,
  DeserializeSegmentedTrieOptions,
  SerializedSegmentedTrie,
  SerializeSegmentedTrieOptions,
} from './serialization'
export {
  TRIE_MAX_DECODE_KEY_SEGMENTS,
  TRIE_MAX_DECODE_NODES,
  TRIE_MAX_DECODE_STRING_TABLE_BYTES,
  deserializeSegmentedTrie,
  deserializeSegmentedTrieJson,
  serializeSegmentedTrie,
  serializeSegmentedTrieJson,
} from './serialization'

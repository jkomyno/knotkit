import type {
  BytesCountMinSketch,
  StringCountMinSketch,
  Uint32CountMinSketch,
  Uint64CountMinSketch,
} from './count-min-sketch'
import type { BytesHyperLogLog, StringHyperLogLog, Uint32HyperLogLog, Uint64HyperLogLog } from './hyperloglog'
import type { BytesMinHash, StringMinHash, Uint32MinHash, Uint64MinHash } from './minhash'
import type {
  BytesSplitBlockBloomFilter,
  StringSplitBlockBloomFilter,
  Uint32SplitBlockBloomFilter,
  Uint64SplitBlockBloomFilter,
} from './split-block-bloom-filter'

export type ScalarSketch =
  | StringSplitBlockBloomFilter
  | BytesSplitBlockBloomFilter
  | Uint32SplitBlockBloomFilter
  | Uint64SplitBlockBloomFilter
  | StringHyperLogLog
  | BytesHyperLogLog
  | Uint32HyperLogLog
  | Uint64HyperLogLog
  | StringCountMinSketch
  | BytesCountMinSketch
  | Uint32CountMinSketch
  | Uint64CountMinSketch
  | StringMinHash
  | BytesMinHash
  | Uint32MinHash
  | Uint64MinHash

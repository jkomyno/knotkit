import {
  bytesCountMinSketch,
  bytesHyperLogLog,
  bytesMinHash,
  bytesSplitBlockBloomFilter,
  stringCountMinSketch,
  stringHyperLogLog,
  stringMinHash,
  stringSplitBlockBloomFilter,
  uint32CountMinSketch,
  uint32HyperLogLog,
  uint32MinHash,
  uint32SplitBlockBloomFilter,
  uint64CountMinSketch,
  uint64HyperLogLog,
  uint64MinHash,
  uint64SplitBlockBloomFilter,
} from '@knotkit/scalar-sketch'
import type {
  BytesCountMinSketch,
  BytesHyperLogLog,
  BytesMinHash,
  BytesSplitBlockBloomFilter,
  ScalarKind,
  ScalarSketch,
  SketchKind,
  StringCountMinSketch,
  StringHyperLogLog,
  StringMinHash,
  StringSplitBlockBloomFilter,
  Uint32CountMinSketch,
  Uint32HyperLogLog,
  Uint32MinHash,
  Uint32SplitBlockBloomFilter,
  Uint64CountMinSketch,
  Uint64HyperLogLog,
  Uint64MinHash,
  Uint64SplitBlockBloomFilter,
} from '@knotkit/scalar-sketch'

export interface PersistenceFactoryCase {
  readonly name: string
  readonly kind: SketchKind
  readonly scalarKind: ScalarKind
  readonly create: () => ScalarSketch
  readonly populate: (sketch: ScalarSketch) => void
  readonly continueTrace: (sketch: ScalarSketch) => void
  readonly observe: (sketch: ScalarSketch) => unknown
}

interface TypedFactoryCase<Sketch extends ScalarSketch> {
  readonly name: string
  readonly kind: SketchKind
  readonly scalarKind: ScalarKind
  readonly create: () => Sketch
  readonly populate: (sketch: Sketch) => void
  readonly continueTrace: (sketch: Sketch) => void
  readonly observe: (sketch: Sketch) => unknown
}

function factoryCase<Sketch extends ScalarSketch>(value: TypedFactoryCase<Sketch>): PersistenceFactoryCase {
  return {
    ...value,
    populate: (sketch) => value.populate(sketch as Sketch),
    continueTrace: (sketch) => value.continueTrace(sketch as Sketch),
    observe: (sketch) => value.observe(sketch as Sketch),
  }
}

const bloomOptions = { expectedEntries: 8, seed: 7n } as const
const hllOptions = { precision: 4, seed: 7n } as const
const countMinOptions = { epsilon: 0.9, confidence: 0.5, seed: 7n } as const
const minHashOptions = { signatureSize: 16, seed: 7n } as const

/** Shared compile-time/runtime enrollment table for all 16 public scalar factories. */
export const persistenceFactoryCases: readonly PersistenceFactoryCase[] = [
  factoryCase<StringSplitBlockBloomFilter>({
    name: 'split-block-bloom-filter/string',
    kind: 'split-block-bloom-filter',
    scalarKind: 'string',
    create: () => stringSplitBlockBloomFilter(bloomOptions),
    populate: (sketch) => sketch.update('alpha'),
    continueTrace: (sketch) => sketch.update('omega'),
    observe: (sketch) => [sketch.updateCount, sketch.mightContain('alpha'), sketch.mightContain('omega')],
  }),
  factoryCase<BytesSplitBlockBloomFilter>({
    name: 'split-block-bloom-filter/bytes',
    kind: 'split-block-bloom-filter',
    scalarKind: 'bytes',
    create: () => bytesSplitBlockBloomFilter(bloomOptions),
    populate: (sketch) => sketch.update(Uint8Array.of(0, 127, 255)),
    continueTrace: (sketch) => sketch.update(Uint8Array.of(1, 2, 3)),
    observe: (sketch) => [sketch.updateCount, sketch.mightContain(Uint8Array.of(0, 127, 255))],
  }),
  factoryCase<Uint32SplitBlockBloomFilter>({
    name: 'split-block-bloom-filter/uint32',
    kind: 'split-block-bloom-filter',
    scalarKind: 'uint32',
    create: () => uint32SplitBlockBloomFilter(bloomOptions),
    populate: (sketch) => sketch.update(0),
    continueTrace: (sketch) => sketch.update(0xffff_ffff),
    observe: (sketch) => [sketch.updateCount, sketch.mightContain(0), sketch.mightContain(0xffff_ffff)],
  }),
  factoryCase<Uint64SplitBlockBloomFilter>({
    name: 'split-block-bloom-filter/uint64',
    kind: 'split-block-bloom-filter',
    scalarKind: 'uint64',
    create: () => uint64SplitBlockBloomFilter(bloomOptions),
    populate: (sketch) => sketch.update(0n),
    continueTrace: (sketch) => sketch.update(0xffff_ffff_ffff_ffffn),
    observe: (sketch) => [sketch.updateCount, sketch.mightContain(0n), sketch.mightContain(0xffff_ffff_ffff_ffffn)],
  }),
  factoryCase<StringHyperLogLog>({
    name: 'hyperloglog/string',
    kind: 'hyperloglog',
    scalarKind: 'string',
    create: () => stringHyperLogLog(hllOptions),
    populate: (sketch) => sketch.update('alpha'),
    continueTrace: (sketch) => sketch.update('omega'),
    observe: (sketch) => sketch.estimate(),
  }),
  factoryCase<BytesHyperLogLog>({
    name: 'hyperloglog/bytes',
    kind: 'hyperloglog',
    scalarKind: 'bytes',
    create: () => bytesHyperLogLog(hllOptions),
    populate: (sketch) => sketch.update(Uint8Array.of(0, 127, 255)),
    continueTrace: (sketch) => sketch.update(Uint8Array.of(1, 2, 3)),
    observe: (sketch) => sketch.estimate(),
  }),
  factoryCase<Uint32HyperLogLog>({
    name: 'hyperloglog/uint32',
    kind: 'hyperloglog',
    scalarKind: 'uint32',
    create: () => uint32HyperLogLog(hllOptions),
    populate: (sketch) => sketch.update(0),
    continueTrace: (sketch) => sketch.update(0xffff_ffff),
    observe: (sketch) => sketch.estimate(),
  }),
  factoryCase<Uint64HyperLogLog>({
    name: 'hyperloglog/uint64',
    kind: 'hyperloglog',
    scalarKind: 'uint64',
    create: () => uint64HyperLogLog(hllOptions),
    populate: (sketch) => sketch.update(0n),
    continueTrace: (sketch) => sketch.update(0xffff_ffff_ffff_ffffn),
    observe: (sketch) => sketch.estimate(),
  }),
  factoryCase<StringCountMinSketch>({
    name: 'count-min-sketch/string',
    kind: 'count-min-sketch',
    scalarKind: 'string',
    create: () => stringCountMinSketch(countMinOptions),
    populate: (sketch) => sketch.update('alpha', 2),
    continueTrace: (sketch) => sketch.update('omega', 3),
    observe: (sketch) => [sketch.totalWeight, sketch.estimate('alpha'), sketch.estimate('omega')],
  }),
  factoryCase<BytesCountMinSketch>({
    name: 'count-min-sketch/bytes',
    kind: 'count-min-sketch',
    scalarKind: 'bytes',
    create: () => bytesCountMinSketch(countMinOptions),
    populate: (sketch) => sketch.update(Uint8Array.of(0, 127, 255), 2),
    continueTrace: (sketch) => sketch.update(Uint8Array.of(1, 2, 3), 3),
    observe: (sketch) => [sketch.totalWeight, sketch.estimate(Uint8Array.of(0, 127, 255))],
  }),
  factoryCase<Uint32CountMinSketch>({
    name: 'count-min-sketch/uint32',
    kind: 'count-min-sketch',
    scalarKind: 'uint32',
    create: () => uint32CountMinSketch(countMinOptions),
    populate: (sketch) => sketch.update(0, 2),
    continueTrace: (sketch) => sketch.update(0xffff_ffff, 3),
    observe: (sketch) => [sketch.totalWeight, sketch.estimate(0), sketch.estimate(0xffff_ffff)],
  }),
  factoryCase<Uint64CountMinSketch>({
    name: 'count-min-sketch/uint64',
    kind: 'count-min-sketch',
    scalarKind: 'uint64',
    create: () => uint64CountMinSketch(countMinOptions),
    populate: (sketch) => sketch.update(0n, 2),
    continueTrace: (sketch) => sketch.update(0xffff_ffff_ffff_ffffn, 3),
    observe: (sketch) => [sketch.totalWeight, sketch.estimate(0n), sketch.estimate(0xffff_ffff_ffff_ffffn)],
  }),
  factoryCase<StringMinHash>({
    name: 'minhash/string',
    kind: 'minhash',
    scalarKind: 'string',
    create: () => stringMinHash(minHashOptions),
    populate: (sketch) => sketch.update('alpha'),
    continueTrace: (sketch) => sketch.update('omega'),
    observe: (sketch) => sketch.similarity(sketch),
  }),
  factoryCase<BytesMinHash>({
    name: 'minhash/bytes',
    kind: 'minhash',
    scalarKind: 'bytes',
    create: () => bytesMinHash(minHashOptions),
    populate: (sketch) => sketch.update(Uint8Array.of(0, 127, 255)),
    continueTrace: (sketch) => sketch.update(Uint8Array.of(1, 2, 3)),
    observe: (sketch) => sketch.similarity(sketch),
  }),
  factoryCase<Uint32MinHash>({
    name: 'minhash/uint32',
    kind: 'minhash',
    scalarKind: 'uint32',
    create: () => uint32MinHash(minHashOptions),
    populate: (sketch) => sketch.update(0),
    continueTrace: (sketch) => sketch.update(0xffff_ffff),
    observe: (sketch) => sketch.similarity(sketch),
  }),
  factoryCase<Uint64MinHash>({
    name: 'minhash/uint64',
    kind: 'minhash',
    scalarKind: 'uint64',
    create: () => uint64MinHash(minHashOptions),
    populate: (sketch) => sketch.update(0n),
    continueTrace: (sketch) => sketch.update(0xffff_ffff_ffff_ffffn),
    observe: (sketch) => sketch.similarity(sketch),
  }),
] satisfies readonly PersistenceFactoryCase[]

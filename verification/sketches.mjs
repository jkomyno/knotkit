import assert from 'node:assert/strict'
import { xxh64 } from 'knotkit/hash'
import * as sketchesMain from 'knotkit/scalar-sketch'
import * as sketchesWire from 'knotkit/scalar-sketch/wire'

const sketchesApi = { ...sketchesMain, ...sketchesWire }
import * as bloom from '../packages/scalar-sketch/__tests__/unit/helpers/split-block-bloom-filter-model.ts'
import * as hll from '../packages/scalar-sketch/__tests__/unit/helpers/hyperloglog-model.ts'
import * as mh from '../packages/scalar-sketch/__tests__/unit/helpers/minhash-model.ts'
import { modelCountMinRowSeeds } from '../packages/scalar-sketch/__tests__/unit/helpers/count-min-sketch-model.ts'

const domains = {
  string: [String, mh.modelUpdateString],
  bytes: [(i) => Uint8Array.of(i), mh.modelUpdateBytes],
  uint32: [Number, mh.modelUpdateUint32],
  uint64: [BigInt, mh.modelUpdateUint64],
}

const families = {
  'split-block-bloom-filter': 'SplitBlockBloomFilter',
  hyperloglog: 'HyperLogLog',
  'count-min-sketch': 'CountMinSketch',
  minhash: 'MinHash',
}

const options = { expectedEntries: 128, precision: 5, signatureSize: 32, epsilon: 0.5, confidence: 0.75 }

function vector(kind, state) {
  if (kind === 'count-min-sketch') {
    return state.counters
  }

  if (kind === 'hyperloglog') {
    return state.registers
  }

  if (kind === 'split-block-bloom-filter') {
    return state.words.flatMap((word) => Array.from({ length: 32 }, (_, i) => (word >>> i) & 1))
  }

  const signature = []

  for (let i = 0; i < state.signatureWords.length; i += 2) {
    const [low, high] = state.signatureWords.slice(i, i + 2)

    signature.push([high >>> 16, high & 65535, low >>> 16, low & 65535])
  }

  return signature
}

export const sketches = []

for (const [kind, suffix] of Object.entries(families)) {
  for (const [domain, [valueOf, updateMin]] of Object.entries(domains)) {
    const factoryName = domain + suffix
    const make = sketchesApi[factoryName]
    const samples = [0, 1, 2, 3].map((op) => {
      const sketch = make(options)

      if (op) {
        sketch.update(valueOf(op))
      }

      return vector(kind, sketchesApi.serializeScalarSketchJson(sketch).state)
    })

    sketches.push({
      samples,
      factory: factoryName,
      constants: `Mode = "${kind}"`,
      pkg: 'scalar-sketch',
      kinds: [kind, domain],
      model: 'Sketch',
      actions: ['update(1)', 'update(2)', 'update(3)'],
      depth: 3,
      replay(history) {
        const sketch = make(options)
        const values = history.map(valueOf)

        for (const value of values) {
          sketch.update(value)
        }

        const { state } = sketchesApi.serializeScalarSketchJson(sketch)
        const left = make(options)
        const right = make(options)

        for (const [i, value] of values.entries()) {
          const half = i % 2 === 0 ? left : right

          half.update(value)
        }

        left.merge(right)
        assert.deepEqual(sketchesApi.serializeScalarSketchJson(left).state, state)

        const small = make({ expectedEntries: 1, precision: 4, signatureSize: 16, epsilon: 0.9, confidence: 0.5 })

        for (const value of values) {
          small.update(value)
        }

        const targets = {
          hyperloglog: [small.precision],
          minhash: [small.signatureSize],
          'count-min-sketch': [small.width, small.depth],
          'split-block-bloom-filter': [small.blockCount],
        }
        const reduced = sketch.reduce(...targets[kind])

        assert.deepEqual(sketchesApi.serializeScalarSketchJson(reduced), sketchesApi.serializeScalarSketchJson(small))

        if (kind === 'minhash') {
          const ref = mh.minHashModel(options.signatureSize)

          for (const value of values) {
            updateMin(ref, value, 0n)
          }

          assert.deepEqual(state, { observed: ref.observed, signatureWords: ref.signatureWords })
          const signature = Uint32Array.from(ref.signatureWords)
          const copy = sketch.snapshot()

          assert.deepEqual(copy, signature)
          copy[0] ^= 1
          assert.deepEqual(sketch.snapshot(), signature)
          assert.deepEqual(left.snapshot(), signature)
          assert.deepEqual(reduced.snapshot(), signature.slice(0, 2 * small.signatureSize))

          const probe = make(options)
          const probeRef = mh.minHashModel(options.signatureSize)

          probe.update(valueOf(1))
          updateMin(probeRef, valueOf(1), 0n)
          assert.equal(sketch.similarity(probe), mh.modelMinHashSimilarity(ref, probeRef))
        } else if (kind === 'count-min-sketch') {
          const width = 2 ** Math.ceil(Math.log2(Math.E / options.epsilon))
          const depth = Math.ceil(-Math.log(1 - options.confidence))
          const hashes = modelCountMinRowSeeds(0n, depth).map((seed) => xxh64(seed))
          const counters = Array(width * depth).fill(0)
          const columns = (value) =>
            hashes.map((hash, row) => row * width + Number(hash[domain](value) % BigInt(width)))

          for (const value of values) {
            for (const i of columns(value)) {
              counters[i]++
            }
          }

          assert.deepEqual(state, { totalWeight: values.length, counters })

          for (const op of [1, 2, 3, 4]) {
            const value = valueOf(op)
            const estimate = Math.min(...columns(value).map((i) => counters[i]))

            assert.equal(sketch.estimate(value), estimate)
          }
        } else {
          const hash = xxh64()
          const filter = kind === 'split-block-bloom-filter'
          const ref = filter
            ? bloom.splitBlockBloomFilterModel(bloom.modelBlockCount(options.expectedEntries))
            : hll.hyperLogLogModel(options.precision)

          for (const value of values) {
            const digest = hash[domain](value)
            const low = Number(digest & 0xffffffffn)
            const high = Number(digest >> 32n)

            if (filter) {
              bloom.modelUpdateDigest(ref, low, high)
            } else {
              hll.modelHyperLogLogDigest(ref, low, high)
            }
          }

          if (filter) {
            assert.deepEqual(state, { updateCount: String(values.length), words: [...bloom.modelWords(ref)] })

            for (const op of [1, 2, 3, 4]) {
              const value = valueOf(op)
              const digest = hash[domain](value)
              const probe = bloom.splitBlockBloomFilterModel(ref.blocks.length)

              bloom.modelUpdateDigest(probe, Number(digest & 0xffffffffn), Number(digest >> 32n))
              const expected = bloom.modelWords(probe).every((mask, i) => (state.words[i] & mask) >>> 0 === mask)

              assert.equal(sketch.mightContain(value), expected)
            }
          } else {
            assert.deepEqual(state.registers, ref.registers)
            assert.ok(Math.abs(sketch.estimate() - hll.modelHyperLogLogEstimate(ref)) < 1e-10)
          }
        }

        return vector(kind, state)
      },
    })
  }
}

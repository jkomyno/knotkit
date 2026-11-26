import { HashInvalidInputError } from '../errors'
import {
  assertBytes,
  assertChunk,
  assertUint32,
  assertUint64,
  writeUint32LittleEndian,
  writeUint64LittleEndian,
} from './scalar'
import { encodeUtf8 } from './utf8'

export interface Hash128 {
  readonly high: bigint
  readonly low: bigint
}

export interface HashIdentity<Kind extends string, Seed extends number | bigint> {
  readonly kind: Kind
  readonly version: string
  readonly seed: Seed
}

export interface HashState<Output> {
  update(chunk: Uint8Array): void
  digest(): Output
  digestInto(out: Uint32Array): void
}

export interface ScalarHash<Kind extends string, Output, Seed extends number | bigint> extends HashIdentity<
  Kind,
  Seed
> {
  bytes(input: Uint8Array): Output
  string(input: string): Output
  uint32(input: number): Output
  uint64(input: bigint): Output
  bytesInto(input: Uint8Array, out: Uint32Array): void
  stringInto(input: string, out: Uint32Array): void
  uint32Into(input: number, out: Uint32Array): void
  uint64Into(input: bigint, out: Uint32Array): void
  create(): HashState<Output>
  encode(output: Output): Uint8Array
  encodeHex(output: Output): string
}

export interface ScalarKernel<State> {
  readonly blockSize: number
  readonly bufferSize: number
  readonly maxInputLength: number
  readonly wordCount: number
  init(): State
  absorbStripes(state: State, bytes: Uint8Array, offset: number, length: number): void
  finalize(state: State, tail: Uint8Array, tailLength: number, totalLength: number, out: Uint32Array): void
}

export interface DigestProjection<Output> {
  readonly wordCount: number
  fromWords(words: Uint32Array): Output
  writeWords(output: unknown, out: Uint32Array): void
  encode(output: unknown): Uint8Array
}

export interface ScalarHashDefinition<Kind extends string, Output, Seed extends number | bigint, State> {
  readonly identity: HashIdentity<Kind, Seed>
  readonly kernel: ScalarKernel<State>
  readonly projection: DigestProjection<Output>
}

/** Build a scalar hash factory around an algorithm-specific streaming kernel. */
export function createScalarHash<Kind extends string, Output, Seed extends number | bigint, State>(
  definition: ScalarHashDefinition<Kind, Output, Seed, State>,
): ScalarHash<Kind, Output, Seed> {
  const { identity, kernel, projection } = definition
  const scalarBuffer = new Uint8Array(8)

  if (kernel.blockSize <= 0 || kernel.bufferSize < kernel.blockSize || kernel.wordCount !== projection.wordCount) {
    throw new HashInvalidInputError('INVALID_DIGEST', 'Hash kernel descriptor is inconsistent')
  }

  const create = (): HashState<Output> => {
    const state = kernel.init()
    const tail = new Uint8Array(kernel.bufferSize)

    let tailLength = 0
    let totalLength = 0
    let finalized = false

    const assertFresh = (): void => {
      if (finalized) {
        throw new HashInvalidInputError('STATE_FINALIZED', 'Hash state has already been finalized')
      }
    }
    const updateBytes = (bytes: Uint8Array, length: number): void => {
      assertFresh()

      if (length === 0) {
        return
      }

      if (length > kernel.maxInputLength - totalLength) {
        throw new HashInvalidInputError('INPUT_TOO_LONG', "Hash input exceeds this algorithm's maximum length")
      }

      totalLength += length
      let offset = 0

      if (tailLength > 0) {
        const needed = kernel.blockSize - tailLength
        const copied = Math.min(needed, length)

        tail.set(bytes.subarray(0, copied), tailLength)
        tailLength += copied
        offset += copied

        if (tailLength === kernel.blockSize) {
          kernel.absorbStripes(state, tail, 0, kernel.blockSize)
          tailLength = 0
        }
      }

      const remaining = length - offset
      const stripeLength = remaining - (remaining % kernel.blockSize)

      if (stripeLength > 0) {
        kernel.absorbStripes(state, bytes, offset, stripeLength)
        offset += stripeLength
      }

      if (offset < length) {
        tail.set(bytes.subarray(offset, length), 0)
        tailLength = length - offset
      }
    }
    const digestInto = (out: Uint32Array): void => {
      assertFresh()
      assertOutput(out, kernel.wordCount)
      kernel.finalize(state, tail, tailLength, totalLength, out)
      finalized = true
    }

    return {
      update(chunk): void {
        assertChunk(chunk)
        updateBytes(chunk, chunk.length)
      },
      digest(): Output {
        const words = new Uint32Array(kernel.wordCount)

        digestInto(words)
        return projection.fromWords(words)
      },
      digestInto,
    }
  }
  const hashInto = (write: (state: HashState<Output>) => void, out: Uint32Array): void => {
    assertOutput(out, kernel.wordCount)
    const state = create()

    write(state)
    state.digestInto(out)
  }
  const hash = (write: (state: HashState<Output>) => void): Output => {
    const state = create()

    write(state)
    return state.digest()
  }

  return Object.freeze({
    ...identity,
    bytes(input: Uint8Array): Output {
      assertBytes(input)
      return hash((state) => state.update(input))
    },
    string(input: string): Output {
      return hash((state) => encodeUtf8(input, (bytes, length) => updatePrefix(state, bytes, length)))
    },
    uint32(input: number): Output {
      assertUint32(input)
      writeUint32LittleEndian(input, scalarBuffer)
      return hash((state) => updatePrefix(state, scalarBuffer, 4))
    },
    uint64(input: bigint): Output {
      assertUint64(input)
      writeUint64LittleEndian(input, scalarBuffer)
      return hash((state) => updatePrefix(state, scalarBuffer, 8))
    },
    bytesInto(input: Uint8Array, out: Uint32Array): void {
      assertBytes(input)
      hashInto((state) => state.update(input), out)
    },
    stringInto(input: string, out: Uint32Array): void {
      hashInto((state) => encodeUtf8(input, (bytes, length) => updatePrefix(state, bytes, length)), out)
    },
    uint32Into(input: number, out: Uint32Array): void {
      assertUint32(input)
      writeUint32LittleEndian(input, scalarBuffer)
      hashInto((state) => updatePrefix(state, scalarBuffer, 4), out)
    },
    uint64Into(input: bigint, out: Uint32Array): void {
      assertUint64(input)
      writeUint64LittleEndian(input, scalarBuffer)
      hashInto((state) => updatePrefix(state, scalarBuffer, 8), out)
    },
    create,
    encode(output: Output): Uint8Array {
      return projection.encode(output)
    },
    encodeHex(output: Output): string {
      return Array.from(projection.encode(output), (byte) => byte.toString(16).padStart(2, '0')).join('')
    },
  })
}

function updatePrefix(state: HashState<unknown>, bytes: Uint8Array, length: number): void {
  state.update(bytes.subarray(0, length))
}

function assertOutput(value: unknown, wordCount: number): asserts value is Uint32Array {
  if (!(value instanceof Uint32Array) || value.length < wordCount) {
    throw new HashInvalidInputError(
      'INVALID_OUTPUT',
      `Hash output must contain at least ${wordCount} unsigned 32-bit words`,
    )
  }
}

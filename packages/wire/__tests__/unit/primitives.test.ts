import { describe, expect, it } from 'bun:test'

import {
  chooseIntegerWidth,
  decodeDeltas,
  encodeDeltas,
  integerWidthMaximum,
  readIntegerRun,
  readSemver,
  readUint32ViewOrCopy,
  readUnsigned,
  writeIntegerRun,
  writeSemver,
  writeUnsigned,
} from '../../src'

import { failureFactories } from '../test-support'

describe('writeIntegerRun', () => {
  it.each([
    [0xff, 1],
    [0x100, 2],
    [0xffff, 2],
    [0x1_0000, 4],
    [0x1_0000_0000, 8],
  ] as const)('chooses width %i for maximum %i', (maximum, width) => {
    expect(chooseIntegerWidth(maximum)).toBe(width)
  })

  it('round-trips fixed-width and delta runs', () => {
    const values = [1, 4, 255, 65_535]

    expect(readIntegerRun(writeIntegerRun(values, 2), 2, values.length, failureFactories)).toEqual(values)
    expect(decodeDeltas(encodeDeltas(values))).toEqual(values)
    expect(decodeDeltas([99, ...encodeDeltas(values), 99], 1, values.length)).toEqual(values)
  })

  it('round-trips safe integers above uint32 through a uint64 field', () => {
    const values = [0x1_0000_0000, Number.MAX_SAFE_INTEGER]

    expect(readIntegerRun(writeIntegerRun(values, 8), 8, values.length, failureFactories)).toEqual(values)
  })

  it('uses a view only when the underlying offset is aligned', () => {
    const aligned = new Uint8Array(8)

    new DataView(aligned.buffer).setUint32(0, 7, true)
    const view = readUint32ViewOrCopy(aligned, 0, 1)
    const unalignedBytes = new Uint8Array(8)

    new DataView(unalignedBytes.buffer).setUint32(1, 9, true)
    const unaligned = readUint32ViewOrCopy(unalignedBytes.subarray(1), 0, 1)

    expect(view.buffer).toBe(aligned.buffer)
    expect(unaligned.buffer).not.toBe(aligned.buffer)
    expect(unaligned).toEqual(Uint32Array.of(9))
  })
})

describe('readIntegerRun', () => {
  it.each([0, 2 ** 32, 2 ** 32 + 1, Number.MAX_SAFE_INTEGER])(
    'round-trips %i through a little-endian width-8 uint64 field',
    (value) => {
      expect(readIntegerRun(writeIntegerRun([value], 8), 8, 1, failureFactories)).toEqual([value])
    },
  )

  it('rejects a width-8 field above the safe-integer range', () => {
    const bytes = new Uint8Array(8)

    new DataView(bytes.buffer).setBigUint64(0, BigInt(Number.MAX_SAFE_INTEGER) + 1n, true)

    expect(() => readIntegerRun(bytes, 8, 1, failureFactories)).toThrow(/safe-integer range/i)
  })
})

describe('writeUnsigned and readUnsigned', () => {
  it.each([1, 2, 4, 8] as const)('round-trip the width-%i maximum at an odd offset in little-endian order', (width) => {
    const view = new DataView(new ArrayBuffer(1 + width))
    const maximum = integerWidthMaximum(width)

    writeUnsigned(view, 1, width, maximum)

    expect(readUnsigned(view, 1, width)).toBe(maximum)
    expect(view.getUint8(1)).toBe(0xff)
    expect(view.getUint8(0)).toBe(0)
  })

  it('agrees with writeIntegerRun byte for byte', () => {
    const values = [0, 1, 0x1234, 0xffff]
    const view = new DataView(new ArrayBuffer(values.length * 2))

    values.forEach((value, index) => writeUnsigned(view, index * 2, 2, value))

    expect(new Uint8Array(view.buffer)).toEqual<unknown>(writeIntegerRun(values, 2))
  })
})

describe('writeSemver', () => {
  it.each(['0.0.0', '1.2.3', '65535.65535.65535'])('round-trips %s through six little-endian bytes', (version) => {
    const view = new DataView(new ArrayBuffer(6))

    writeSemver(view, 0, version)

    expect(readSemver(view, 0)).toBe(version)
  })

  it('writes three unsigned 16-bit fields from the requested offset', () => {
    const view = new DataView(new ArrayBuffer(8))

    writeSemver(view, 2, '1.2.3')

    expect(new Uint8Array(view.buffer)).toEqual(Uint8Array.of(0, 0, 1, 0, 2, 0, 3, 0))
  })

  it.each(['1.2', '1.2.3.4', '1.2.x', '1.2.-1', '65536.0.0', '1.2.3-beta', '1.2.3 ', ''])(
    'rejects the version %s',
    (version) => {
      const view = new DataView(new ArrayBuffer(6))

      expect(() => writeSemver(view, 0, version)).toThrow(/version/i)
    },
  )
})

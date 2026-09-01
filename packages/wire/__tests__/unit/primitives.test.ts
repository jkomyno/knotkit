import { describe, expect, it } from 'vitest'

import {
  chooseIntegerWidth,
  decodeDeltas,
  encodeDeltas,
  readIntegerRun,
  readUint32ViewOrCopy,
  writeIntegerRun,
} from 'src'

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

  it('round-trips safe integers above uint32 without BigInt reads', () => {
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

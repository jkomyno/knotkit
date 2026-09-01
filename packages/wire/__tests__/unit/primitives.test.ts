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
  ] as const)('chooses width %i for maximum %i', (maximum, width) => {
    expect(chooseIntegerWidth(maximum)).toBe(width)
  })

  it('round-trips fixed-width and delta runs', () => {
    const values = [1, 4, 255, 65_535]
    expect(readIntegerRun(writeIntegerRun(values, 2), 2, values.length, failureFactories)).toEqual(values)
    expect(decodeDeltas(encodeDeltas(values))).toEqual(values)
  })

  it('uses a view only when the underlying offset is aligned', () => {
    const aligned = new Uint8Array(8)
    new DataView(aligned.buffer).setUint32(0, 7, true)
    const view = readUint32ViewOrCopy(aligned, 0, 1)
    const unaligned = readUint32ViewOrCopy(aligned.subarray(1), 0, 1)

    expect(view.buffer).toBe(aligned.buffer)
    expect(unaligned.buffer).not.toBe(aligned.buffer)
  })
})

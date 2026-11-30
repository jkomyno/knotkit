import { describe, expect, it } from 'bun:test'
import { captureError } from 'knotkit/testing'
import { ViewBytes } from '../../../__tests__/view-bytes'
import { bytesPrefixEnd, commonPrefixLength, compareBytes } from '../../src'

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values)

describe('compareBytes', () => {
  it('orders bytes as unsigned values', () => {
    expect(compareBytes(bytes(0x7f), bytes(0x80))).toBe(-1)
    expect(compareBytes(bytes(0xff), bytes(0x00))).toBe(1)
  })

  it('orders a proper prefix before its extension', () => {
    expect(compareBytes(bytes(), bytes(0x00))).toBe(-1)
    expect(compareBytes(bytes(1, 2), bytes(1))).toBe(1)
  })

  it('returns zero for equal contents in distinct arrays', () => {
    expect(compareBytes(bytes(1, 2, 3), bytes(1, 2, 3))).toBe(0)
  })

  it('reads a subarray view from its own offset', () => {
    const backing = bytes(9, 1, 2, 9)

    expect(compareBytes(backing.subarray(1, 3), bytes(1, 2))).toBe(0)
  })
})

describe('commonPrefixLength', () => {
  it('counts the shared leading bytes', () => {
    expect(commonPrefixLength(bytes(1, 2, 3), bytes(1, 2, 4))).toBe(2)
    expect(commonPrefixLength(bytes(1, 2), bytes(1, 2, 3))).toBe(2)
    expect(commonPrefixLength(bytes(5), bytes(6))).toBe(0)
    expect(commonPrefixLength(bytes(), bytes(1))).toBe(0)
  })
})

describe('bytesPrefixEnd', () => {
  it('increments the last byte', () => {
    expect(bytesPrefixEnd(bytes(1, 2))).toEqual(bytes(1, 3))
  })

  it('drops trailing 0xff bytes before incrementing', () => {
    expect(bytesPrefixEnd(bytes(1, 0xff, 0xff))).toEqual(bytes(2))
  })

  it('returns undefined when no finite bound exists', () => {
    expect(bytesPrefixEnd(bytes())).toBeUndefined()
    expect(bytesPrefixEnd(bytes(0xff, 0xff))).toBeUndefined()
  })

  it('leaves the prefix unchanged when its slice returns a view', () => {
    const prefix = ViewBytes.of(9, 1, 2, 0xff).subarray(1)

    expect(bytesPrefixEnd(prefix)).toEqual(bytes(1, 3))
    expect([...prefix]).toEqual([1, 2, 0xff])
  })

  it('rejects a value that is not a Uint8Array', () => {
    expect(captureError(() => bytesPrefixEnd([1] as unknown as Uint8Array))).toMatchObject({
      moduleName: 'knotkit/key-encoding',
      code: 'INVALID_KEY_VALUE',
    })
  })
})

import { describe, expect, it } from 'bun:test'
import { restartPointSortedBlock } from '../../src'
import { captureError, invalidInput, plain, RESTART_INTERVALS, stringEntries, text, utf8 } from './helpers/harness'

const fruit = stringEntries([
  ['apple', 'red'],
  ['apricot', 'orange'],
  ['banana', 'yellow'],
  ['blueberry', 'blue'],
  ['cherry', 'dark red'],
])

function keys(entries: Iterable<readonly [Uint8Array, Uint8Array]>): (string | undefined)[] {
  return [...entries].map(([key]) => text(key))
}

/** Entries 0 through 39, every key yielded in one reused buffer. */
function* reusedKeyBuffer(): Generator<readonly [Uint8Array, Uint8Array]> {
  const key = new Uint8Array(1)

  for (let byte = 0; byte < 40; byte += 1) {
    key[0] = byte
    yield [key, Uint8Array.of(byte)]
  }
}

describe('restartPointSortedBlock', () => {
  it('reports the kind, size, byte length, and key bounds of an empty block', () => {
    const block = restartPointSortedBlock([])

    expect(block.kind).toBe('restart-point')
    expect(block.size).toBe(0)
    expect(block.byteLength).toBe(8)
    expect(block.firstKey).toBeUndefined()
    expect(block.lastKey).toBeUndefined()
    expect(block.get(utf8('a'))).toBeUndefined()
    expect(block.has(new Uint8Array(0))).toBe(false)
    expect(block.ceiling(new Uint8Array(0))).toBeUndefined()
    expect([...block]).toStrictEqual([])
    expect([...block.entries(utf8('a'), utf8('b'))]).toStrictEqual([])
  })

  it.each(RESTART_INTERVALS)('answers point reads at restart interval %i', (restartInterval) => {
    const block = restartPointSortedBlock(fruit, { restartInterval })

    expect(block.size).toBe(5)
    expect(text(block.firstKey)).toBe('apple')
    expect(text(block.lastKey)).toBe('cherry')

    for (const [key, value] of fruit) {
      expect(text(block.get(key))).toBe(text(value))
      expect(block.has(key)).toBe(true)
    }

    expect(block.get(utf8('apples'))).toBeUndefined()
    expect(block.has(utf8('appl'))).toBe(false)
    expect(block.has(utf8('a'))).toBe(false)
    expect(block.has(utf8('zebra'))).toBe(false)
  })

  it.each(RESTART_INTERVALS)('finds the ceiling at restart interval %i', (restartInterval) => {
    const block = restartPointSortedBlock(fruit, { restartInterval })

    expect(keys([block.ceiling(new Uint8Array(0))!])).toStrictEqual(['apple'])
    expect(keys([block.ceiling(utf8('apple'))!])).toStrictEqual(['apple'])
    expect(keys([block.ceiling(utf8('applf'))!])).toStrictEqual(['apricot'])
    expect(keys([block.ceiling(utf8('b'))!])).toStrictEqual(['banana'])
    expect(keys([block.ceiling(utf8('c'))!])).toStrictEqual(['cherry'])
    expect(block.ceiling(utf8('cherry\u0000'))).toBeUndefined()
    expect(text(block.ceiling(utf8('blue'))?.[1])).toBe('blue')
  })

  it.each(RESTART_INTERVALS)('walks full, open, and half-open ranges at restart interval %i', (restartInterval) => {
    const block = restartPointSortedBlock(fruit, { restartInterval })

    expect(keys(block.entries())).toStrictEqual(['apple', 'apricot', 'banana', 'blueberry', 'cherry'])
    expect(keys(block)).toStrictEqual(keys(block.entries()))
    expect(keys(block.entries(utf8('apricot')))).toStrictEqual(['apricot', 'banana', 'blueberry', 'cherry'])
    expect(keys(block.entries(utf8('b')))).toStrictEqual(['banana', 'blueberry', 'cherry'])
    expect(keys(block.entries(utf8('b'), utf8('c')))).toStrictEqual(['banana', 'blueberry'])
    expect(keys(block.entries(utf8('apple'), utf8('banana')))).toStrictEqual(['apple', 'apricot'])
    expect(keys(block.entries(utf8('banana'), utf8('banana')))).toStrictEqual([])
    expect(keys(block.entries(utf8('d')))).toStrictEqual([])
  })

  it('exposes the iterator as the same function as entries', () => {
    const block = restartPointSortedBlock(fruit)

    expect(block[Symbol.iterator]).toBe(block.entries)
  })

  it('stores empty keys and empty values', () => {
    const block = restartPointSortedBlock([
      [new Uint8Array(0), new Uint8Array(0)],
      [Uint8Array.of(0), Uint8Array.of(1, 2)],
      [Uint8Array.of(0, 0), new Uint8Array(0)],
    ])

    expect(block.get(new Uint8Array(0))).toStrictEqual(new Uint8Array(0))
    expect(block.get(Uint8Array.of(0, 0))).toStrictEqual(new Uint8Array(0))
    expect(block.firstKey).toStrictEqual(new Uint8Array(0))
    expect(plain(block)).toStrictEqual([
      [[], []],
      [[0], [1, 2]],
      [[0, 0], []],
    ])
  })

  it('reads a key from any byte offset of its buffer', () => {
    const backing = utf8('xxbananaxx')
    const block = restartPointSortedBlock(fruit)

    expect(text(block.get(backing.subarray(2, 8)))).toBe('yellow')
  })

  it('accepts entries from a generator that reuses one buffer for every key', () => {
    const block = restartPointSortedBlock(reusedKeyBuffer(), { restartInterval: 4 })

    expect(block.size).toBe(40)
    expect(block.get(Uint8Array.of(17))).toStrictEqual(Uint8Array.of(17))
  })

  it('prefix-compresses keys between restart points', () => {
    const shared = Array.from(
      { length: 64 },
      (_, index) => [utf8(`user:0000000:${String(index).padStart(3, '0')}`), Uint8Array.of(index)] as const,
    )
    const compressed = restartPointSortedBlock(shared, { restartInterval: 16 })
    const whole = restartPointSortedBlock(shared, { restartInterval: 1 })

    expect(compressed.byteLength).toBeLessThan(whole.byteLength / 2)
    expect(plain(compressed)).toStrictEqual(plain(whole))
  })

  it('copies its input, so later writes to the caller arrays change nothing', () => {
    const key = utf8('key')
    const value = utf8('value')
    const block = restartPointSortedBlock([[key, value]])

    key.fill(0)
    value.fill(0)

    expect(text(block.get(utf8('key')))).toBe('value')
  })

  it('returns copies, so writes to what a read returns change nothing', () => {
    const block = restartPointSortedBlock(fruit, { restartInterval: 2 })

    block.get(utf8('banana'))!.fill(0)
    block.firstKey!.fill(0)
    block.lastKey!.fill(0)
    const [ceilingKey, ceilingValue] = block.ceiling(utf8('b'))!

    ceilingKey.fill(0)
    ceilingValue.fill(0)

    for (const [entryKey, entryValue] of block) {
      entryKey.fill(0)
      entryValue.fill(0)
    }

    expect(keys(block)).toStrictEqual(['apple', 'apricot', 'banana', 'blueberry', 'cherry'])
    expect(text(block.get(utf8('banana')))).toBe('yellow')
    expect(text(block.firstKey)).toBe('apple')
    expect(text(block.lastKey)).toBe('cherry')
  })

  it('keeps independent iterators apart from each other and from point reads', () => {
    const block = restartPointSortedBlock(fruit, { restartInterval: 2 })
    const first = block.entries()
    const second = block.entries(utf8('b'))

    expect(text(first.next().value?.[0])).toBe('apple')
    expect(text(second.next().value?.[0])).toBe('banana')
    expect(block.get(utf8('cherry'))).toBeDefined()
    expect(text(first.next().value?.[0])).toBe('apricot')
    expect(text(second.next().value?.[0])).toBe('blueberry')
  })

  it('is frozen', () => {
    const block = restartPointSortedBlock(fruit)

    expect(Object.isFrozen(block)).toBe(true)
  })
})

describe('restartPointSortedBlock failures', () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'rejects restart interval %s',
    (restartInterval) => {
      expect(captureError(() => restartPointSortedBlock([], { restartInterval }))).toStrictEqual(
        invalidInput('INVALID_RESTART_INTERVAL'),
      )
    },
  )

  it('rejects keys out of order', () => {
    const entries = stringEntries([
      ['b', ''],
      ['a', ''],
    ])

    expect(captureError(() => restartPointSortedBlock(entries))).toStrictEqual(invalidInput('UNSORTED_KEY'))
  })

  it('rejects a key that extends past the next one', () => {
    const entries = stringEntries([
      ['ab', ''],
      ['a', ''],
    ])

    expect(captureError(() => restartPointSortedBlock(entries))).toStrictEqual(invalidInput('UNSORTED_KEY'))
  })

  it('rejects a repeated key', () => {
    const entries = stringEntries([
      ['a', '1'],
      ['a', '2'],
    ])

    expect(captureError(() => restartPointSortedBlock(entries))).toStrictEqual(invalidInput('DUPLICATE_KEY'))
  })

  it.each([
    ['a non-iterable', 42],
    ['null', null],
    ['an entry that is not a pair', [[utf8('a')]]],
    ['a string key', [['a', utf8('1')]]],
    ['a non-byte value', [[utf8('a'), [1]]]],
  ])('rejects %s as INVALID_ENTRY', (_label, entries) => {
    expect(captureError(() => restartPointSortedBlock(entries as never))).toStrictEqual(invalidInput('INVALID_ENTRY'))
  })

  it('rejects a key argument that is not bytes', () => {
    const block = restartPointSortedBlock(fruit)

    expect(captureError(() => block.get('apple' as never))).toStrictEqual(invalidInput('INVALID_KEY'))
    expect(captureError(() => block.has(undefined as never))).toStrictEqual(invalidInput('INVALID_KEY'))
    expect(captureError(() => block.ceiling([97] as never))).toStrictEqual(invalidInput('INVALID_KEY'))
    expect(captureError(() => block.entries('a' as never))).toStrictEqual(invalidInput('INVALID_KEY'))
    expect(captureError(() => block.entries(utf8('a'), null as never))).toStrictEqual(invalidInput('INVALID_KEY'))
  })

  it('rejects a range whose end sorts before its start, when entries is called', () => {
    const block = restartPointSortedBlock(fruit)

    expect(captureError(() => block.entries(utf8('b'), utf8('a')))).toStrictEqual(invalidInput('INVALID_RANGE'))
  })
})

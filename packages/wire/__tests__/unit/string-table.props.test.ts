import fc from 'fast-check'
import { decodeStringTable, encodeStringTable } from '../../src'
import { test } from 'bun:test'

import { failureFactories } from '../test-support'

test('round-trips string tables', () => {
  fc.assert(
    fc.property(fc.array(fc.string(), { maxLength: 128 }), (strings) => {
      return JSON.stringify(decodeStringTable(encodeStringTable(strings), failureFactories)) === JSON.stringify(strings)
    }),
  )
})

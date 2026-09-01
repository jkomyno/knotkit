import { fc, test } from '@fast-check/vitest'
import { decodeStringTable, encodeStringTable } from 'src'

import { failureFactories } from '../test-support'

test.prop([fc.array(fc.string(), { maxLength: 128 })])('round-trips string tables', (strings) => {
  return JSON.stringify(decodeStringTable(encodeStringTable(strings), failureFactories)) === JSON.stringify(strings)
})

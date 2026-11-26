import { binaryFuse16StaticFilter } from 'knotkit/static-filter'
import { deserializeStaticFilter, serializeStaticFilter } from 'knotkit/static-filter/wire'

const encoder = new TextEncoder()

/** A 16-bit filter written beside a static index and reloaded, answering the same way after the round trip. */
export default function example(): unknown[] {
  const keys = Array.from({ length: 1_000 }, (_, index) => encoder.encode(`object/${index}`))
  const filter = binaryFuse16StaticFilter(keys)
  const restored = deserializeStaticFilter(serializeStaticFilter(filter))

  return [
    restored.kind,
    restored.size,
    keys.every((key) => restored.mightContain(key)),
    restored.mightContain(encoder.encode('object/missing')),
  ]
}

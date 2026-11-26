import { binaryFuse8StaticFilter } from 'knotkit/static-filter'

const encoder = new TextEncoder()

/** A filter over the keys of one immutable table, built once and probed before a disk read. */
export default function example(): unknown[] {
  const filter = binaryFuse8StaticFilter(
    ['user:1', 'user:2', 'user:3', 'user:2'].map((key) => encoder.encode(key)),
    { seed: 42n },
  )

  return [
    filter.size,
    filter.fingerprintBits,
    filter.mightContain(encoder.encode('user:2')),
    filter.mightContain(encoder.encode('user:404')),
  ]
}

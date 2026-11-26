import { bytesSplitBlockBloomFilter } from 'knotkit/scalar-sketch'

/** The same filter over raw bytes, such as content digests, without decoding them to strings. */
export default function example(): boolean[] {
  const filter = bytesSplitBlockBloomFilter({ expectedEntries: 1_000, seed: 7n })

  filter.update(new Uint8Array([0xde, 0xad, 0xbe, 0xef]))
  return [filter.mightContain(new Uint8Array([0xde, 0xad, 0xbe, 0xef])), filter.mightContain(new Uint8Array([0x00]))]
}

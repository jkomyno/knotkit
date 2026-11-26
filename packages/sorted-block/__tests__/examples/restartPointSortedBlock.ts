import { restartPointSortedBlock } from 'knotkit/sorted-block'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** A point read, a ceiling seek, and a half-open range scan over one immutable block of sorted entries. */
export default function example(): unknown[] {
  const block = restartPointSortedBlock(
    ['apple', 'apricot', 'banana', 'blueberry', 'cherry'].map(
      (fruit, index) => [encoder.encode(fruit), Uint8Array.of(index)] as const,
    ),
    { restartInterval: 2 },
  )
  const range = block.entries(encoder.encode('apricot'), encoder.encode('blueberry'))

  return [
    block.size,
    block.get(encoder.encode('banana'))?.[0],
    block.has(encoder.encode('b')),
    decoder.decode(block.ceiling(encoder.encode('b'))?.[0]),
    [...range].map(([key]) => decoder.decode(key)),
  ]
}

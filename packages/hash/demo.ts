import { xxh64 } from 'knotkit/hash'
import type { Demo } from '../../scripts/demos/types'

function countBits(bits: bigint): number {
  let count = 0
  while (bits !== 0n) {
    bits &= bits - 1n
    count += 1
  }
  return count
}

export const demo: Demo = {
  title: 'XXH64 fingerprints',
  context: 'XXH64 turns bytes into a short fingerprint. Flipping an input bit can change many bits in the result.',
  build: () => {
    const hash = xxh64()
    const original = new TextEncoder().encode('Knotkit!')
    const digest = hash.bytes(original)
    const bitPositions = Array.from({ length: original.length * 8 }, (_, bit) => bit)
    const changed = bitPositions.map((bit) => {
      const copy = original.slice()
      copy[Math.floor(bit / 8)] ^= 1 << (bit % 8)
      return countBits(hash.bytes(copy) ^ digest)
    })
    return {
      summary: [
        `XXH64 of "Knotkit!" at seed 0: ${hash.encodeHex(digest)}.`,
        `Flipping each input bit in turn changed between ${Math.min(...changed)} and ${Math.max(...changed)} digest bits.`,
        'Use this deterministic fingerprint to identify bytes. Use a cryptographic hash for adversarial inputs.',
      ],
      figures: [
        {
          id: 'digest-bit-changes',
          plots: [
            {
              title: 'Flip one input bit and count the changed digest bits',
              xLabel: 'Input bit index',
              yLabel: 'Changed digest bits (out of 64)',
              series: [{ label: 'XXH64, seed 0', x: bitPositions, y: changed, kind: 'scatter' }],
            },
          ],
        },
      ],
    }
  },
}

import { contentAddressedStore } from 'knotkit/cas'
import { xxh64 } from 'knotkit/hash'
import type { Demo } from '../../scripts/demos/types'

export const demo: Demo = {
  title: 'Store identical artifacts once',
  context:
    'A content-addressed store gives identical bytes the same key, so repeated writes share one stored artifact.',
  build: async () => {
    const blobs = new Map<string, Uint8Array>()
    const hash = xxh64()
    const store = contentAddressedStore({
      backend: {
        has: async (address) => blobs.has(address),
        get: async (address) => blobs.get(address),
        set: async (address, bytes) => {
          blobs.set(address, bytes)
        },
      },
      hash: (bytes) => hash.encodeHex(hash.bytes(bytes)),
      magic: Uint8Array.of(0x4b, 0x4b, 0x48, 0x50),
    })
    const values = [0, 0, 1, 0, 2, 1, 2, 0, 1, 2, 0, 1]
    const storedCounts = [0]

    let address = ''

    for (const value of values) {
      address = await store.add({
        payloadVersion: 1,
        packageHeader: Uint8Array.of(1, 0, 0, 0),
        sections: [{ tag: 1, bytes: Uint8Array.of(value) }],
      })
      storedCounts.push(blobs.size)
    }

    const loaded = await store.get(address)
    const x = storedCounts.map((_, count) => count)
    const firstWrites = x.filter((count) => count > 0 && storedCounts[count] > storedCounts[count - 1])
    const requests = values.length
    const stored = blobs.size

    return {
      summary: [
        `${values.length} writes requested, ${blobs.size} distinct blobs stored.`,
        `Reading ${address} verifies its address and returns payload ${loaded?.sections[0].bytes[0]}.`,
        'Identical artifact bytes share one address and one backend entry.',
      ],
      figures: [
        {
          id: 'duplicate-writes',
          plots: [
            {
              title: `${requests} add requests stored ${stored} blobs: only a first occurrence writes`,
              xLabel: 'Add requests',
              yLabel: 'Stored blobs',
              xTicks: [0, ...firstWrites, requests].map((value) => ({ value, label: String(value) })),
              yTicks: [0, stored, requests].map((value) => ({ value, label: String(value) })),
              series: [
                { label: 'One blob per request', x, y: x, colorIndex: 5 },
                { label: 'Content-addressed backend', x, y: storedCounts, kind: 'step', colorIndex: 0 },
              ],
              notes: [
                {
                  x: requests,
                  y: stored,
                  text: `${requests - stored} duplicates, ${requests / stored}× fewer blobs`,
                  placement: 'above',
                },
              ],
            },
          ],
        },
      ],
    }
  },
}

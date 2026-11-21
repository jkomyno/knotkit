import { inspectEnvelope, serializeEnvelope } from 'knotkit/wire'
import type { Demo } from '../../scripts/demos/types'

function envelope(size: number, integrity: boolean): Uint8Array {
  return serializeEnvelope({
    magic: Uint8Array.of(0x4b, 0x4b, 0x45, 0x58),
    payloadVersion: 1,
    packageHeader: Uint8Array.of(1),
    sections: [{ tag: 1, bytes: new Uint8Array(size) }],
    integrity,
  })
}

export const demo: Demo = {
  title: 'Measure binary envelope overhead',
  context: 'Frame bounded payloads and compare overhead with and without an optional checksum.',
  build: () => {
    const sizes = [16, 32, 64, 128, 256, 512, 1_024]
    const overhead = (integrity: boolean): number[] => sizes.map((size) => envelope(size, integrity).length - size)
    const framingOnly = overhead(false)
    const checksummed = overhead(true)
    const decoded = inspectEnvelope(envelope(16, true))
    return {
      summary: [
        `A 16-byte payload adds ${framingOnly[0]} bytes of framing or ${checksummed[0]} bytes with a checksum.`,
        `Inspected version ${decoded.payloadVersion} and recovered ${decoded.sections[0].bytes.length} payload bytes.`,
        'The optional checksum detects accidental corruption.',
      ],
      figures: [
        {
          id: 'envelope-overhead',
          plots: [
            {
              title: 'Framing overhead stays constant as the payload grows',
              xLabel: 'Payload (bytes)',
              yLabel: 'Framing overhead (bytes)',
              xScale: 'log',
              series: [
                { label: 'Framing only', x: sizes, y: framingOnly },
                { label: 'Framing with checksum', x: sizes, y: checksummed },
              ],
            },
          ],
        },
      ],
    }
  },
}

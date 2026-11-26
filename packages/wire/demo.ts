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

const grouped = new Intl.NumberFormat('en-US').format

export const demo: Demo = {
  title: 'Measure binary envelope overhead',
  context: 'Frame bounded payloads and compare overhead with and without an optional checksum.',
  build: () => {
    const sizes = Array.from({ length: 11 }, (_, power) => 16 * 2 ** power)
    const overhead = (integrity: boolean): number[] => sizes.map((size) => envelope(size, integrity).length - size)
    const share = (bytes: readonly number[]): number[] =>
      bytes.map((framing, index) => (100 * framing) / (framing + sizes[index]))
    const framingOnly = overhead(false)
    const checksummed = overhead(true)
    const framingShare = share(framingOnly)
    const checksummedShare = share(checksummed)
    const kibibyte = sizes.indexOf(1024)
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
              title: `Framing is a fixed ${framingOnly[0]} B: ${Math.round(framingShare[0])}% of the envelope around a 16-byte payload, ${Math.round(framingShare[kibibyte])}% at 1 KiB`,
              xLabel: 'Payload (bytes)',
              yLabel: 'Framing share of the envelope (%)',
              xScale: 'log',
              xTicks: [16, 64, 256, 1024, 4096, 16_384].map((value) => ({ value, label: grouped(value) })),
              yTicks: [0, 25, 50, 75].map((value) => ({ value, label: String(value) })),
              legend: false,
              notes: [
                {
                  x: sizes[2],
                  y: checksummedShare[2],
                  text: `${checksummed[0]} B with checksum (${Math.round(checksummedShare[kibibyte])}% at 1 KiB)`,
                  placement: 'right',
                },
                { x: sizes[2], y: framingShare[2], text: `${framingOnly[0]} B framing only`, placement: 'left' },
              ],
              series: [
                { label: `${checksummed[0]} B with checksum`, x: sizes, y: checksummedShare, colorIndex: 1 },
                { label: `${framingOnly[0]} B framing only`, x: sizes, y: framingShare, colorIndex: 0 },
              ],
            },
          ],
        },
      ],
    }
  },
}

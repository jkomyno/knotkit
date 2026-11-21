import { denseBitset, roaringBitset } from 'knotkit/bitset'
import type { Demo, DemoResult } from '../../scripts/demos/types'

function rankAndSize(): DemoResult {
  const horizon = 65_536
  const densities = [1, 4, 16, 64, 256, 1024, 4096, 16_384, horizon]
  const bitmapBytes = horizon / 8

  const recent = denseBitset({ items: [1, 3, 7, 9, 16, 24] })
  const prior = roaringBitset({ items: [0, 3, 9, 24, 31] })

  return {
    summary: [
      `Two exact sets share ${recent.intersectionSize(prior)} IDs. The third recent ID is ${recent.at(2)}.`,
      `One far ID needs ${bitmapBytes} dense bitmap bytes or 2 bytes of Roaring array payload in this model.`,
      'Roaring converts its array container to a bitmap above 4,096 IDs. The model excludes headers and directory entries.',
    ],
    figures: [
      {
        id: 'density-and-storage',
        plots: [
          {
            title: 'Payload size over a fixed ID span',
            xLabel: 'IDs present in a span of 65,536',
            yLabel: 'Payload model (bytes)',
            xScale: 'log',
            yScale: 'log',
            series: [
              { label: 'Dense bitset', x: densities, y: densities.map(() => bitmapBytes) },
              { label: 'Roaring bitset', x: densities, y: densities.map((count) => Math.min(2 * count, bitmapBytes)) },
            ],
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'The same ID span in two bitset layouts',
  context: 'A bitset records membership by ID. Dense and Roaring layouts use different amounts of space as it fills.',
  build: rankAndSize,
}

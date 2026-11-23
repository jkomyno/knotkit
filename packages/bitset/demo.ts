import { denseBitset, roaringBitset } from 'knotkit/bitset'
import { readRange } from '../../scripts/demos/types'
import type { Demo, DemoResult, DemoValues, RangeInput } from '../../scripts/demos/types'

const spanInput: RangeInput = {
  kind: 'range',
  id: 'span',
  label: 'ID span',
  min: 16_384,
  max: 262_144,
  step: 1,
  value: 65_536,
  scale: 'power-of-two',
}

function rankAndSize(values?: DemoValues): DemoResult {
  const horizon = readRange(spanInput, values)
  const densities: number[] = []
  for (let count = 1; count < horizon; count *= 4) {
    densities.push(count)
  }
  densities.push(horizon)
  const bitmapBytes = horizon / 8

  const recent = denseBitset({ items: [1, 3, 7, 9, 16, 24] })
  const prior = roaringBitset({ items: [0, 3, 9, 24, 31] })

  const conversion = 4096
  const roaringBytes = densities.map((count) => Math.min(2 * count, bitmapBytes))
  const ratio = bitmapBytes / roaringBytes[0]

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
            title: `Roaring stays smaller than dense until ${conversion.toLocaleString('en-US')} IDs, then matches it`,
            xLabel: `IDs present in a span of ${horizon.toLocaleString('en-US')}`,
            yLabel: 'Roaring payload model (bytes)',
            xScale: 'log',
            yScale: 'log',
            xTicks: [1, 16, 256, conversion, horizon].map((value) => ({
              value,
              label: value.toLocaleString('en-US'),
            })),
            series: [{ label: 'Roaring bitset', x: densities, y: roaringBytes }],
            references: [
              {
                axis: 'y',
                value: bitmapBytes,
                label: `Dense bitset: ${bitmapBytes.toLocaleString('en-US')} bytes at every count`,
              },
              { axis: 'x', value: conversion, label: 'Array becomes a bitmap', labelPosition: 'low' },
            ],
            notes: [
              {
                x: densities[0],
                y: roaringBytes[0],
                text: `${roaringBytes[0]} bytes, ${ratio.toLocaleString('en-US')}× less than dense`,
                placement: 'right',
              },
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
  inputs: [spanInput],
  build: rankAndSize,
}

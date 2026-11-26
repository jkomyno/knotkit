import type { Demo } from '../../scripts/demos/types'
import { DOT_PRODUCTS, groupedDot, packWeights } from './src'

const signed = (value: number, digits = 2): string =>
  (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(digits)

function reconstruct(weights: Float32Array): number[] {
  const row = packWeights(weights)

  return [...weights].map((_, index) => {
    const unit = new Float32Array(weights.length)

    unit[index] = 1
    return groupedDot(row, unit)
  })
}

export const demo: Demo = {
  title: 'Quantized dot product',
  context: 'Pack four weights into one byte and trace how rounding changes their dot product.',
  build: () => {
    const weights = Float32Array.of(-0.9, -0.3, 0.1, 0.8)
    const input = Float32Array.of(2, -1, 3, 1)
    const row = packWeights(weights)
    const byte = row.codes[0]
    const scores = Object.values(DOT_PRODUCTS).map((score) => score(row, input))
    const positions = [1, 2, 3, 4]
    const reconstructed = reconstruct(weights)
    const exact = [0]
    const packed = [0]

    for (const n of positions) {
      exact.push(exact[n - 1] + weights[n - 1] * input[n - 1])
      packed.push(packed[n - 1] + reconstructed[n - 1] * input[n - 1])
    }

    const grid = Array.from({ length: 201 }, (_, index) => Math.round(index - 100) / 100)
    const staircase = reconstruct(Float32Array.from(grid))
    const levels = [...new Set(staircase)].toSorted((left, right) => left - right)
    const codeOf = (level: number): string => levels.indexOf(level).toString(2).padStart(2, '0')
    const thresholds = levels.slice(1).map((level, index) => (level + levels[index]) / 2)
    const exactFinal = exact[weights.length]
    const packedFinal = packed[weights.length]

    return {
      summary: [
        `Four Float32 weights (${weights.byteLength} bytes) pack into ${row.codes.byteLength} byte, 0x${byte.toString(16)}.`,
        `Reconstructed weights in input order: ${reconstructed.join(', ')}.`,
        `With activations [${input.join(', ')}], the dot product changes from ${exactFinal.toFixed(2)} to ${scores[0].toFixed(2)}.`,
        `Expanded, scalar and grouped scoring give ${scores.map((x) => x.toFixed(2)).join(', ')}.`,
      ],
      figures: [
        {
          id: 'four-weights-one-byte',
          plots: [
            {
              title: `Each weight snaps to one of ${levels.length} levels; all four fit byte 0x${byte.toString(16)}`,
              xLabel: 'Float32 weight',
              yLabel: 'Two-bit reconstruction (code)',
              xTicks: [grid[0], ...thresholds, grid[grid.length - 1]].map((value) => ({ value, label: signed(value) })),
              yTicks: levels.map((value) => ({ value, label: `${signed(value)} (${codeOf(value)})` })),
              notes: [...weights].map((weight, index) => ({
                x: Math.max(weight, grid[0] + 0.15),
                y: reconstructed[index],
                text: `${signed(weight, 1)} → ${codeOf(reconstructed[index])}`,
                placement: 'above',
              })),
              bands: [
                {
                  label: 'Rounding error',
                  x: grid,
                  lower: grid.map((value, index) => Math.min(value, staircase[index])),
                  upper: grid.map((value, index) => Math.max(value, staircase[index])),
                  colorIndex: 5,
                },
              ],
              series: [
                { label: 'Rounding rule', kind: 'step', x: grid, y: staircase, colorIndex: 1 },
                { label: 'The four weights', kind: 'scatter', x: [...weights], y: reconstructed, colorIndex: 0 },
              ],
            },
            {
              title: `Rounding flips the sign: ${signed(exactFinal)} becomes ${signed(packedFinal)}`,
              xLabel: 'Weights accumulated',
              yLabel: 'Running dot product',
              xTicks: [0, ...positions].map((value) => ({ value, label: String(value) })),
              references: [{ axis: 'y', value: 0 }],
              yTicks: [Math.min(...exact, ...packed), -1, 0, Math.max(...exact, ...packed)].map((value) => ({
                value,
                label: value === 0 ? '0' : signed(value),
              })),
              series: [
                { label: `Original weights ${signed(exactFinal)}`, x: [0, ...positions], y: exact, colorIndex: 5 },
                { label: `Packed weights ${signed(packedFinal)}`, x: [0, ...positions], y: packed, colorIndex: 1 },
              ],
            },
          ],
        },
      ],
    }
  },
}

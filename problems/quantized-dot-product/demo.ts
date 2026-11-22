import type { Demo } from '../../scripts/demos/types'
import { DOT_PRODUCTS, groupedDot, packWeights } from './src'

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
    // A unit vector picks out one reconstructed weight from the packed row.
    const reconstructed = positions.map((position) => {
      const unit = new Float32Array(weights.length)
      unit[position - 1] = 1
      return groupedDot(row, unit)
    })
    const exact = [0]
    const packed = [0]
    for (const n of positions) {
      exact.push(exact[n - 1] + weights[n - 1] * input[n - 1])
      packed.push(groupedDot(packWeights(weights.subarray(0, n)), input.subarray(0, n)))
    }
    return {
      summary: [
        `Four Float32 weights (${weights.byteLength} bytes) pack into ${row.codes.byteLength} byte, 0x${byte.toString(16)}.`,
        `Reconstructed weights in input order: ${reconstructed.join(', ')}.`,
        `With activations [${input.join(', ')}], the dot product changes from ${exact[weights.length].toFixed(2)} to ${scores[0].toFixed(2)}.`,
        `Expanded, scalar and grouped scoring give ${scores.map((x) => x.toFixed(2)).join(', ')}.`,
      ],
      figures: [
        {
          id: 'four-weights-one-byte',
          plots: [
            {
              title: 'Four weights packed into one byte',
              xLabel: 'Weight position',
              yLabel: 'Weight value',
              xTicks: positions.map((value) => ({ value, label: String(value) })),
              series: [
                { label: 'Original', kind: 'scatter', x: positions, y: [...weights] },
                { label: 'Two-bit reconstruction', kind: 'scatter', x: positions, y: reconstructed },
              ],
            },
            {
              title: 'Rounding changes the final sign',
              xLabel: 'Weights accumulated',
              yLabel: 'Running dot product',
              xTicks: [0, ...positions].map((value) => ({ value, label: String(value) })),
              series: [
                { label: 'Original weights', x: [0, ...positions], y: exact },
                { label: 'Packed weights', x: [0, ...positions], y: packed },
              ],
            },
          ],
        },
      ],
    }
  },
}

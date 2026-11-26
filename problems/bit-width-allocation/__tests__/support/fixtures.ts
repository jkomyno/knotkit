import { splitmix32 } from 'knotkit/prng'
import { allocationProblem, BitCount, type AllocationProblem } from '../../src'
import specs from '../../fixtures/workloads.json'

interface Fixture {
  readonly name: string
  readonly load: () => { readonly problem: AllocationProblem; readonly budget: BitCount }
}

export function loadFixtures(): readonly Fixture[] {
  const trap: Fixture = {
    name: specs.trap.name,
    load() {
      const { parameters, reductions, extraBits, fixedBits } = specs.trap
      const layers = parameters.map((size, i) => ({
        parameters: size,
        options: [
          { width: 2, loss: reductions[i] },
          { width: 3, loss: 0 },
        ],
      }))
      const baseline = parameters.reduce((sum, n) => sum + 2 * n, fixedBits)

      return {
        problem: allocationProblem(layers, BitCount.make(fixedBits)),
        budget: BitCount.make(baseline + extraBits),
      }
    },
  }

  return [
    trap,
    ...specs.generated.map((spec) => ({
      name: spec.name,
      load() {
        const random = splitmix32(spec.seed)
        const layers = Array.from({ length: spec.layers }, () => {
          const parameters = 2 + Math.floor(random() * 30)
          const sensitivity = 1 + Math.floor(random() * 100)

          return { parameters, options: [2, 3, 4].map((width) => ({ width, loss: sensitivity * 4 ** (4 - width) })) }
        })
        const parameters = layers.reduce((sum, l) => sum + l.parameters, 0)

        return {
          problem: allocationProblem(layers, BitCount.make(spec.fixedBits)),
          budget: BitCount.make(spec.fixedBits + Math.floor(parameters * 2.75)),
        }
      },
    })),
  ]
}

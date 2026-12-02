import { solveLeastFixpoint } from 'knotkit/fixpoint'

const ids = [0, 1]
const has = (mask, bit) => (mask & (1 << bit)) !== 0

export const leastFixpoint = {
  pkg: 'fixpoint',
  factory: 'solveLeastFixpoint',
  kinds: [],
  model: 'LeastFixpoint',
  actions: Array.from({ length: 255 }, (_, i) => `solve Boolean system ${i + 1}`),
  depth: 1,
  replay([mask = 0]) {
    const result = solveLeastFixpoint({
      roots: ids.filter((id) => has(mask, 6 + id)),
      equations: ids.map((id) => {
        const dependencies = ids.filter((dep) => has(mask, 2 * id + dep))

        return {
          id,
          dependencies,
          evaluate: (read) => has(mask, 4 + id) || dependencies.some(read),
        }
      }),
      bottom: false,
      lessThanOrEqual: (a, b) => !a || b,
      maxEvaluations: 6,
    })

    return result.status === 'converged' ? ids.map((id) => result.facts.get(id) ?? 'unreached') : []
  },
}

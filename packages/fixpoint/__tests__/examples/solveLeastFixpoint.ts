import { solveLeastFixpoint } from 'knotkit/fixpoint'

type Definition = 'A' | 'B' | 'allowNull'

export default function example(): {
  readonly status: string
  readonly acceptsNull: boolean | undefined
} {
  const result = solveLeastFixpoint<Definition, boolean>({
    roots: ['B'],
    bottom: false,
    lessThanOrEqual: (left, right) => !left || right,
    maxEvaluations: 12,
    equations: [
      {
        id: 'A',
        dependencies: ['B', 'allowNull'],
        evaluate: (read) => read('B') || read('allowNull'),
      },
      { id: 'B', dependencies: ['A'], evaluate: (read) => read('A') },
      { id: 'allowNull', dependencies: [], evaluate: () => true },
    ],
  })

  return {
    status: result.status,
    acceptsNull: result.status === 'converged' ? result.facts.get('B') : undefined,
  }
}

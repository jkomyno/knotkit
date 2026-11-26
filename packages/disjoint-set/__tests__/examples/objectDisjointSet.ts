import { objectDisjointSet } from 'knotkit/disjoint-set'

export default function example(): unknown[] {
  const first = { id: 1 }
  const second = { id: 1 }
  const groups = objectDisjointSet([first, second])

  return [groups.areConnected(first, second), groups.unite(first, second), groups.setCount]
}

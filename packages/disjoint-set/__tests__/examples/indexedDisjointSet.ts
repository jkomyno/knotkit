import { indexedDisjointSet } from 'knotkit/disjoint-set'

export default function example(): unknown[] {
  const groups = indexedDisjointSet(2)
  const next = groups.append()

  groups.unite(0, next)
  return [next, groups.areConnected(0, 2), groups.setCount]
}

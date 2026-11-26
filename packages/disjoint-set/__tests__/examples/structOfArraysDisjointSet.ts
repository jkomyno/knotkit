import { structOfArraysDisjointSet } from 'knotkit/disjoint-set'

export default function example(): unknown[] {
  const groups = structOfArraysDisjointSet(['west', 'east'])

  groups.add('bridge')
  groups.unite('west', 'bridge')
  groups.unite('bridge', 'east')
  return [groups.areConnected('east', 'west'), groups.size, groups.setCount]
}

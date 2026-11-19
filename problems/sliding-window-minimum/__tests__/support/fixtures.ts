import { WindowWidth } from 'src'
import { splitmix32 } from '@knotkit/prng'
import spec from '../../fixtures/workloads.json'

export const widths: readonly WindowWidth[] = spec.widths.map(WindowWidth.make)

function randomValues(keyCount: number): number[] {
  const random = splitmix32(spec.seed)
  return Array.from({ length: spec.length }, () => Math.floor(random() * keyCount))
}

export function loadFixtures(): ReadonlyArray<{ readonly name: string; readonly load: () => number[] }> {
  return [
    { name: 'random', load: () => randomValues(2 ** 32) },
    { name: 'increasing', load: () => Array.from({ length: spec.length }, (_, i) => i) },
    { name: 'decreasing', load: () => Array.from({ length: spec.length }, (_, i) => spec.length - i) },
    { name: 'duplicate-heavy', load: () => randomValues(spec.duplicateKeyCount) },
  ]
}

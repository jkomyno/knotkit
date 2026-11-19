import { splitmix32 } from '@knotkit/prng'
import spec from '../../fixtures/workloads.json'

export const widths: readonly number[] = [...spec.widths, ...spec.wideWidths]
export const wideWidths: readonly number[] = spec.wideWidths

function randomValues(keyCount: number): number[] {
  const random = splitmix32(spec.seed)
  return Array.from({ length: spec.length }, () => Math.floor(random() * keyCount))
}

export function loadFixtures(): ReadonlyArray<{ readonly name: string; readonly load: () => number[] }> {
  return [
    { name: 'random', load: () => randomValues(spec.randomKeyCount) },
    { name: 'increasing', load: () => Array.from({ length: spec.length }, (_, i) => i) },
    { name: 'duplicate-heavy', load: () => randomValues(spec.duplicateKeyCount) },
  ]
}

import { WindowWidth } from '../../src/window-width'
import { splitmix32 } from 'knotkit/prng'
import spec from '../../fixtures/workloads.json'

export const widths: readonly WindowWidth[] = [...spec.widths, ...spec.wideWidths].map(WindowWidth.make)
export const wideWidths: readonly number[] = spec.wideWidths

interface Fixture {
  readonly name: string
  readonly load: () => number[]
}

interface BoundedFixture extends Fixture {
  readonly keyCount: number
}

function randomFixture(name: string, keyCount: number): BoundedFixture {
  return {
    name,
    keyCount,
    load: () => {
      const random = splitmix32(spec.seed)

      return Array.from({ length: spec.length }, () => Math.floor(random() * keyCount))
    },
  }
}

export function boundedFixtures(): readonly BoundedFixture[] {
  return [randomFixture('random', spec.randomKeyCount), randomFixture('duplicate-heavy', spec.duplicateKeyCount)]
}

export function loadFixtures(): readonly Fixture[] {
  const [random, duplicateHeavy] = boundedFixtures()

  return [random, { name: 'increasing', load: () => Array.from({ length: spec.length }, (_, i) => i) }, duplicateHeavy]
}

import programs from '../../fixtures/programs.json'
import type { BasicBlock } from '../../src'

export const fixtureUrl: URL = new URL('../../fixtures/programs.json', import.meta.url)
export const prefixLengths: readonly number[] = programs.prefixLengths

export function loadFixtures(): readonly { readonly name: string; readonly load: () => readonly BasicBlock[] }[] {
  return programs.programs.map(({ name, blocks }) => ({ name, load: () => blocks }))
}

/** Insert straight-line blocks on the edge into the loop fixture, shifting its block IDs by the prefix length. */
export function prefixedLoop(length: number): readonly BasicBlock[] {
  const prefix = Array.from({ length }, (_, i) => ({ uses: [], defines: [], successors: [i + 1] }))
  const loop = programs.programs[1].blocks.map((block) => ({
    ...block,
    successors: block.successors.map((successor) => successor + length),
  }))

  return [...prefix, ...loop]
}

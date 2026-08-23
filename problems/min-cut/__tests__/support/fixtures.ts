import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type Graph, parseGraph } from 'src'

const fixturesUrl = new URL('../../fixtures/', import.meta.url)
const INPUT_NAME = /^input_random_(\d+)_(\d+)\.txt$/

export interface FixtureCase {
  readonly id: number
  readonly vertexCount: number
  readonly inputName: string
  readonly outputName: string
}

export const FIXTURE_CASES: readonly FixtureCase[] = Object.freeze(
  readdirSync(fileURLToPath(fixturesUrl))
    .flatMap((inputName) => {
      const match = INPUT_NAME.exec(inputName)

      if (match === null) {
        return []
      }

      const id = Number(match[1])
      return [{ id, vertexCount: Number(match[2]), inputName, outputName: `output_random_${match[1]}_${match[2]}.txt` }]
    })
    .toSorted((left, right) => left.id - right.id),
)

export function readFixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(name, fixturesUrl)), 'utf8')
}

export function readFixtureGraph(fixture: FixtureCase): Graph {
  return parseGraph(readFixture(fixture.inputName))
}

export function readExpectedCut(fixture: FixtureCase): number {
  return Number(readFixture(fixture.outputName).trim())
}

export function fixtureSha256(name: string): string {
  return createHash('sha256').update(readFixture(name)).digest('hex')
}

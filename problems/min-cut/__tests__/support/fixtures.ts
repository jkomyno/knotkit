import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type Graph, parseGraph } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

function readFixture(path: string): string {
  return readFileSync(path, 'utf8')
}

function fixtureNames(pattern: RegExp): string[] {
  return readdirSync(fixturesDirectory).filter((name) => pattern.test(name))
}

export interface Fixture {
  readonly name: string
  readonly index: number
  readonly vertexCount: number
  readonly expectedCut: number
  load(): Graph
}

const INPUT_PATTERN = /^input_random_(\d+)_(\d+)\.txt$/

export function loadFixtures(): readonly Fixture[] {
  const names = fixtureNames(INPUT_PATTERN)

  const fixtures = names.map((name): Fixture => {
    const match = INPUT_PATTERN.exec(name)

    if (match === null) {
      throw new Error(`Fixture name ${name} does not match the upstream input pattern`)
    }

    const expectedText = readFixture(`${fixturesDirectory}output${name.slice('input'.length)}`)
    const expectedCut = Number(expectedText.trim())

    if (!Number.isInteger(expectedCut)) {
      throw new Error(`Expected cut for ${name} is not an integer: ${JSON.stringify(expectedText)}`)
    }

    return {
      name,
      index: Number(match[1]),
      vertexCount: Number(match[2]),
      expectedCut,
      load: () => parseGraph(readFixture(`${fixturesDirectory}${name}`)),
    }
  })

  return fixtures.toSorted((left, right) => left.vertexCount - right.vertexCount || left.index - right.index)
}

export function countExpectedCutFiles(): number {
  return fixtureNames(/^output_random_\d+_\d+\.txt$/).length
}

export function fixtureSha256(name: string): string {
  return createHash('sha256')
    .update(readFixture(`${fixturesDirectory}${name}`))
    .digest('hex')
}

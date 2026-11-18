import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type WordDictionary, parseWords } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

function readFixture(name: string): string {
  return readFileSync(`${fixturesDirectory}${name}`, 'utf8')
}

/**
 * One vendored word list.
 *
 * `load()` parses on demand rather than at discovery time, matching the
 * `problem-mst` and `problem-min-cut` fixture shape. Parsing here costs one
 * `Map` of 5,757 words and building a graph over it costs more, so a test file
 * that only reads the inventory never pays for the graph.
 */
export interface Fixture {
  /** File name inside `fixtures/`. */
  readonly name: string
  /** The word count the upstream file is documented to hold. */
  readonly wordCount: number
  /** Parse the file into a dictionary. Allocates a fresh dictionary on every call. */
  readonly load: () => WordDictionary
}

/** The upstream word list, and the count its documentation states. */
const WORDS_FIXTURE = { name: 'sgb-words.txt', wordCount: 5_757 } as const

/**
 * Every vendored fixture, discovered by name rather than by scanning the
 * directory: this package vendors exactly one data file, and a count assertion
 * in the dataset suite is what notices if a second appears.
 */
export function loadFixtures(): readonly Fixture[] {
  return [
    {
      name: WORDS_FIXTURE.name,
      wordCount: WORDS_FIXTURE.wordCount,
      load: () => parseWords(readFixture(WORDS_FIXTURE.name)),
    },
  ]
}

/** Every file in `fixtures/`, so a missing license or an unexpected extra file fails loudly. */
export function fixtureNames(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

/** SHA-256 hex digest of one file in `fixtures/`, for pinning upstream bytes. */
export function fixtureSha256(name: string): string {
  return createHash('sha256').update(readFixture(name)).digest('hex')
}

/** The text of one file in `fixtures/`, so a suite can read terms it did not write. */
export function fixtureText(name: string): string {
  return readFixture(name)
}

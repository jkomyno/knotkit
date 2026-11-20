import { sha256Hex } from '@knotkit/testing'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type WordDictionary, parseWords } from 'src'

const fixturesDirectory = fileURLToPath(new URL('../../fixtures/', import.meta.url))

function readFixture(name: string): string {
  return readFileSync(`${fixturesDirectory}${name}`, 'utf8')
}

export interface Fixture {
  readonly name: string
  readonly wordCount: number
  readonly load: () => WordDictionary
}

const WORDS_FIXTURE = { name: 'sgb-words.txt', wordCount: 5_757 } as const

export function loadFixtures(): readonly Fixture[] {
  return [
    {
      name: WORDS_FIXTURE.name,
      wordCount: WORDS_FIXTURE.wordCount,
      load: () => parseWords(readFixture(WORDS_FIXTURE.name)),
    },
  ]
}

export function fixtureNames(): readonly string[] {
  return readdirSync(fixturesDirectory).toSorted()
}

export function fixtureSha256(name: string): Promise<string> {
  return sha256Hex(readFixture(name))
}

export function fixtureText(name: string): string {
  return readFixture(name)
}

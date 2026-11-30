import { describe, expect, it } from 'bun:test'
import { fixtureNames, fixtureSha256, fixtureText, loadFixtures } from '../support/fixtures'

const fixtures = loadFixtures()

describe('sgb-words fixture', () => {
  it('vendors the upstream word list beside its copying terms', () => {
    expect(fixtureNames()).toEqual(['LICENSE.sgb', 'sgb-words.txt'])
    expect(fixtures.map(({ name }) => name)).toEqual(['sgb-words.txt'])
  })

  it('pins the upstream bytes, the documented word count, and the word length', async () => {
    const [fixture] = fixtures
    const dictionary = fixture.load()

    expect(await fixtureSha256('sgb-words.txt')).toBe(
      '52a04f4fb860953c2a29c2769014bd8b12d090a19e7577a460a2a2586bd6d4ce',
    )
    expect(dictionary.size).toBe(fixture.wordCount)
    expect(dictionary.size).toBe(5_757)
    expect(dictionary.wordLength).toBe(5)
  })

  it('keeps the file order the vertex numbering depends on', () => {
    const dictionary = fixtures[0].load()

    expect(dictionary.words[0]).toBe('which')
    expect(dictionary.words.at(-1)).toBe('pupal')
    expect(dictionary.indexOf('chaos')).toBe(1_350)
  })

  it('keeps the copying terms that permit redistribution', () => {
    const terms = fixtureText('LICENSE.sgb')

    expect(terms).toContain('may be freely copied and distributed, provided that')
    expect(terms).toContain('no changes whatsoever are made')
    expect(terms).toContain('Public-domain sources for all programs and data of The Stanford GraphBase')
    expect(terms).toContain('https://www-cs-faculty.stanford.edu/~knuth/sgb.html')
  })
})

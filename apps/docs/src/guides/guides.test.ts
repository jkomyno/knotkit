import { describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { guides } from './catalog'
import { doctest } from './doctest'

// Inside the app, so the knotkit/* paths in tsconfig.json resolve to the module sources.
const scratch = path.join(import.meta.dir, '.doctest')

describe('doctest', () => {
  test('turns a literal comment into an assertion and leaves prose alone', () => {
    const { source, assertions } = doctest(
      [
        "queue.pop() // 'layout'",
        'observe(40) // 30, after 10 left the window',
        'queue.updateKey(0, 1) // a user waits',
      ].join('\n'),
    )
    expect(assertions).toBe(2)
    expect(source).toContain("expect(queue.pop()).toEqual('layout')")
    expect(source).toContain('expect(observe(40)).toEqual(30)')
    expect(source).toContain('queue.updateKey(0, 1) // a user waits')
  })

  test('keeps a bracketed literal whole', () => {
    const { source } = doctest("cache.set('c', 3) // [{ key: 'b', value: 2 }], what was evicted")
    expect(source).toContain("toEqual([{ key: 'b', value: 2 }])")
  })
})

describe('guides', () => {
  mkdirSync(scratch, { recursive: true })

  for (const guide of guides) {
    test(`${guide.slug}: every stated result holds`, async () => {
      const snippet = readFileSync(path.join(import.meta.dir, `${guide.slug}.ts`), 'utf8')
      const { source, assertions } = doctest(snippet)
      expect(assertions).toBeGreaterThan(0)
      const target = path.join(scratch, `${guide.slug}.ts`)
      writeFileSync(target, source)
      await import(target)
    })
  }
})

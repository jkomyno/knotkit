import { describe, expect, spyOn, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { guideVariants, runnerGuides, variantFile } from './catalog'
import { doctest } from './doctest'
import { runnable } from './runnable'

// Inside the app, so the knotkit/* paths in tsconfig.json resolve to the module sources.
const scratch = path.join(import.meta.dir, '.doctest')

const snippetOf = (file: string): string => readFileSync(path.join(import.meta.dir, file), 'utf8')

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

describe('runnable', () => {
  test('strips types and instruments a stated result', () => {
    const { source, checks } = runnable(['const top: number[] = [1, 2]', 'top.length // 2'].join('\n'))

    expect(checks).toBe(1)
    expect(source).not.toContain(': number[]')
    expect(source).toContain('__check("top.length", () => (top.length), 2, "2")')
  })
})

describe('guides', () => {
  mkdirSync(scratch, { recursive: true })

  for (const guide of runnerGuides) {
    for (const variant of guideVariants) {
      const file = variantFile(guide.slug, variant)
      const name = `${guide.slug}${variant.suffix || ''}`

      test(`${name}: every stated result holds`, async () => {
        const { source, assertions } = doctest(snippetOf(file))

        expect(assertions).toBeGreaterThan(0)
        const target = path.join(scratch, `${name}.ts`)

        writeFileSync(target, source)
        await import(target)
      })

      test(`${name}: the module the page runs states the same results`, async () => {
        const snippet = snippetOf(file)
        const { source, checks } = runnable(snippet)

        // One reader of the snippet feeds both uses, so the page cannot run fewer checks than the test asserts.
        expect(checks).toBe(doctest(snippet).assertions)
        const target = path.join(scratch, `${name}.runnable.ts`)

        writeFileSync(target, source)
        const printed = spyOn(console, 'log').mockImplementation(() => {})

        try {
          const module = await import(target)

          expect(module.statedResults.map((check: { ok: boolean }) => check.ok)).toStrictEqual(
            Array.from({ length: checks }, () => true),
          )
          expect(printed).toHaveBeenCalledTimes(checks)
        } finally {
          printed.mockRestore()
        }
      })
    }
  }
})

const kilobytes = (cell: string | undefined): string => `${(Number(cell?.replaceAll(',', '')) / 1000).toFixed(1)} KB`

describe('per-client-rate-limit note', () => {
  const readme = readFileSync(
    path.join(import.meta.dir, '../../../../problems/per-client-rate-limit/README.md'),
    'utf8',
  )
  const row = (preset: string): readonly string[] => {
    const line = readme
      .split('\n')
      .find((text) => text.startsWith(`| \`${preset}\``) && /^\|[^|]+\|\s+[\d.]+\s+\|/.test(text))

    if (line === undefined) {
      throw new Error(`no ${preset} row in the per-client-rate-limit benchmark table`)
    }

    return line.split('|').map((cell) => cell.trim())
  }
  const note = runnerGuides.find((guide) => guide.slug === 'per-client-rate-limit')?.note ?? ''

  test('quotes the fixed-window and Map rows of the benchmark table', () => {
    const meter = row('fixed-window')
    const baseline = row('map-fixed-window')

    expect(note).toContain(`64 clients in ${kilobytes(meter[5])}`)
    expect(note).toContain(`4,146 in ${kilobytes(baseline[5])}`)
    expect(note).toContain(`about ${Math.round(Number(meter[2]) / Number(baseline[2]))} times the cost per decision`)
    expect(readme).toContain('inside 64 clients')
    expect(readme).toContain('at 4,146 clients')
  })
})

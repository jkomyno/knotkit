/**
 * Every text and control color the theme declares, against every surface it
 * sits on, in both themes. The pairs are read from theme.css itself, so a
 * palette edit that drops below WCAG AA fails here before anyone sees it.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const css = readFileSync(path.join(import.meta.dir, '../styles/theme.css'), 'utf8')

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  const body = css.slice(start, css.indexOf('\n}', start))

  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, name, value]) => [name, value]),
  )
}

const dark = block(':root')
const light = { ...dark, ...block(":root[data-theme='light']") }

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255

    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(foreground: string, background: string): number {
  const [high, low] = [luminance(foreground), luminance(background)].toSorted((left, right) => right - left)

  return (high + 0.05) / (low + 0.05)
}

// [foreground, background, floor]: 4.5 for text, 3 for control edges.
const pairs: readonly (readonly [string, string, number])[] = [
  ['--sl-color-white', '--sl-color-black', 4.5],
  ['--sl-color-white', '--kx-panel', 4.5],
  ['--sl-color-gray-1', '--sl-color-black', 4.5],
  ['--sl-color-gray-2', '--sl-color-black', 4.5],
  ['--sl-color-gray-2', '--kx-panel', 4.5],
  ['--sl-color-gray-3', '--sl-color-black', 4.5],
  ['--sl-color-gray-3', '--kx-panel', 4.5],
  ['--sl-color-text-accent', '--sl-color-black', 4.5],
  ['--sl-color-text-accent', '--kx-panel', 4.5],
  ['--sl-color-black', '--sl-color-white', 4.5],
  ['--sl-color-gray-4', '--sl-color-black', 3],
]

for (const [name, theme] of [
  ['dark', dark],
  ['light', light],
] as const) {
  describe(`${name} theme`, () => {
    for (const [foreground, background, floor] of pairs) {
      test(`${foreground} on ${background} reaches ${floor}:1`, () => {
        const [fg, bg] = [theme[foreground], theme[background]]

        expect(fg).toBeDefined()
        expect(bg).toBeDefined()
        expect(contrast(fg ?? '', bg ?? '')).toBeGreaterThanOrEqual(floor)
      })
    }
  })
}

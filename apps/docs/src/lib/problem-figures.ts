/**
 * A problem's figures, drawn once by `scripts/generate.ts` and read here at build
 * time. A problem demo reads its fixtures with Node APIs, so it cannot run
 * inside Astro's bundle; the JSON it wrote holds the same shape a module demo
 * returns, and both variants of every figure.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { problemFiguresDirectory } from './problem-figure-path'
import type { RenderedDemo } from './render-figures'

// `process.cwd()` is `apps/docs` for both `bun run dev` and `bun run build`.
const directory = path.resolve(process.cwd(), problemFiguresDirectory)

export function renderProblemDemo(name: string): RenderedDemo {
  return JSON.parse(readFileSync(path.join(directory, `${name}.json`), 'utf8')) as RenderedDemo
}

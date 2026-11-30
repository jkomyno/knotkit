// A separate Bun process lets CPU-bound demos run concurrently with independent figures.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Demo } from '../../../scripts/demos/types'
import { renderDefaultDemo } from '../src/lib/render-figures'
import { repoRoot } from './lib/repo'

const [group, name] = process.argv.slice(2)
const url = pathToFileURL(path.join(repoRoot, group, name, 'demo.ts'))
const { demo }: { demo: Demo } = await import(url.href)
const style = readFileSync(path.join(repoRoot, 'scripts/demos/knotkit.mplstyle'), 'utf8')
const output = await renderDefaultDemo(style, name, demo, group === 'packages')

process.stdout.write(JSON.stringify(output, null, 2) + '\n')

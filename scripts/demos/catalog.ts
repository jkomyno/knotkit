import { readdir } from 'node:fs/promises'
import manifest from '../../packages/package.json' with { type: 'json' }
import type { Demo } from './types'

interface DemoEntry {
  readonly command: string
  readonly directory: URL
}

const packagesRoot = new URL('../../packages/', import.meta.url)
const problemsRoot = new URL('../../problems/', import.meta.url)

export async function catalog(): Promise<readonly DemoEntry[]> {
  const modules = Object.entries(manifest.exports)
    .filter(([path, target]) => typeof target !== 'string' && !path.slice(2).includes('/'))
    .map(([path]) => path.slice(2))
    .toSorted()
  const problems = []
  for (const entry of await readdir(problemsRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && (await Bun.file(new URL(`${entry.name}/package.json`, problemsRoot)).exists())) {
      problems.push(entry.name)
    }
  }
  return [
    ...modules.map((name) => ({ command: `demo:${name}`, directory: new URL(`${name}/`, packagesRoot) })),
    ...problems.toSorted().map((name) => ({
      command: `demo:problem:${name}`,
      directory: new URL(`${name}/`, problemsRoot),
    })),
  ]
}

export async function loadDemo(entry: DemoEntry): Promise<Demo> {
  const source = new URL('demo.ts', entry.directory)
  if (!(await Bun.file(source).exists())) {
    throw new Error(`Missing demo script for ${entry.command}`)
  }
  const { demo }: { readonly demo: Demo } = await import(source.href)
  return demo
}

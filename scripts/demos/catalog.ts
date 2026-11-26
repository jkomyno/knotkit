import { readdir } from 'node:fs/promises'
import manifest from '../../packages/package.json' with { type: 'json' }
import { moduleDirectories } from '../package-modules'
import type { Demo } from './types'

interface DemoOwner {
  readonly command: string
  readonly directory: URL
}

const packagesRoot = new URL('../../packages/', import.meta.url)
const problemsRoot = new URL('../../problems/', import.meta.url)

export async function demoOwners(): Promise<readonly DemoOwner[]> {
  const modules = moduleDirectories(manifest).toSorted()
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

export async function catalog(owners?: readonly DemoOwner[]): Promise<readonly DemoOwner[]> {
  const entries = []

  for (const owner of owners ?? (await demoOwners())) {
    if (await Bun.file(new URL('demo.ts', owner.directory)).exists()) {
      entries.push(owner)
    }
  }

  return entries
}

export async function loadDemo(entry: DemoOwner): Promise<Demo> {
  const source = new URL('demo.ts', entry.directory)
  const { demo }: { readonly demo: Demo } = await import(source.href)

  return demo
}

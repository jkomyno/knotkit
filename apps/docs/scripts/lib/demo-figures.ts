import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { availableParallelism } from 'node:os'
import { staticDemoFile } from '../../src/lib/static-demo'
import { buildInputKey } from './build-inputs'
import { docsRoot, type Catalog } from './repo'

// A problem can import another problem's solver, test fixture, or recorded benchmark.
function figureCacheKey(): string | undefined {
  const inputs = [
    'problems',
    'packages',
    'scripts',
    'evidence/benchmarks',
    'bun.lock',
    'bunfig.toml',
    'tsconfig*.json',
    'package.json',
    'apps/docs/bun.lock',
    'apps/docs/package.json',
    'apps/docs/src/lib/render-figures.ts',
    'apps/docs/scripts/lib/demo-figures.ts',
    'apps/docs/scripts/lib/build-inputs.ts',
    'apps/docs/scripts/render-demo.ts',
    'apps/docs/src/lib/static-demo.ts',
    'apps/docs/scripts/lib/repo.ts',
  ]

  return buildInputKey(inputs)
}

export async function demoFigureAssets(catalog: Catalog): Promise<{ path: string; contents: string }[]> {
  const jobs = [
    ...catalog.problems.filter((problem) => problem.demo).map(({ name }) => ({ group: 'problems' as const, name })),
    ...catalog.modules.filter((module) => module.demo).map(({ name }) => ({ group: 'packages' as const, name })),
  ]
  const assets: { path: string; contents: string }[] = []
  const key = figureCacheKey()
  const directory = path.join(docsRoot, 'node_modules/.astro/demo-figures')
  const pending = jobs.values()

  mkdirSync(directory, { recursive: true })

  async function renderPending(): Promise<void> {
    for (const { group, name } of pending) {
      const output = staticDemoFile(group, name)
      const cache = path.join(directory, group + '-' + name)

      if (key && existsSync(cache)) {
        const cached = readFileSync(cache, 'utf8')

        if (cached.startsWith(key + '\n')) {
          assets.push({ path: output, contents: cached.slice(key.length + 1) })
          continue
        }
      }

      const child = Bun.spawn(
        [process.execPath, '--conditions=@knotkit/source', 'scripts/render-demo.ts', group, name],
        {
          cwd: docsRoot,
          stdout: 'pipe',
          stderr: 'inherit',
        },
      )
      const [contents, status] = await Promise.all([new Response(child.stdout).text(), child.exited])

      if (status !== 0) {
        throw new Error(`Could not generate figures for ${group}/${name} (exit ${status})`)
      }

      assets.push({ path: output, contents })

      if (key) {
        const temporary = `${cache}.${process.pid}.tmp`

        writeFileSync(temporary, key + '\n' + contents)
        renameSync(temporary, cache)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, renderPending))
  return assets
}

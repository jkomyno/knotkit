// Workers restores Astro's cache into a fresh checkout. Only dist/ is needed by Wrangler.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { $ } from 'bun'

import { setupRenderer } from '../../../scripts/demos/setup'
import { buildInputKey } from './lib/build-inputs'
import { docsRoot, repoRoot } from './lib/repo'
import { sourceRevision } from './lib/source-revision'

const output = path.join(docsRoot, 'dist')
const cache = path.join(docsRoot, 'node_modules/.astro/workers-site')
const files = new Bun.Glob('**/*')
const nodeVersion = Bun.spawnSync(['node', '--version']).stdout.toString().trim()

function siteKey(): string | undefined {
  // Vite may also read local dotenv files. Let Astro handle those builds directly.
  if (
    !sourceRevision ||
    !nodeVersion ||
    readdirSync(docsRoot).some((name) => name === '.env' || name.startsWith('.env.'))
  ) {
    return undefined
  }

  // Keep this aligned with the docs workflow's source inputs; include unstaged source files locally.
  return buildInputKey(
    [
      'apps/docs',
      'packages',
      'problems',
      'scripts',
      'evidence/benchmarks',
      'bun.lock',
      'package.json',
      'tsconfig*.json',
      'bunfig.toml',
      '.mise.toml',
    ],
    [
      sourceRevision,
      nodeVersion,
      process.env['DOCS_SITE_URL'],
      process.env['TZ'],
      process.env['LANG'],
      process.env['NODE_ENV'],
      Object.entries(process.env)
        .filter(([key]) => /^(?:PUBLIC_|VITE_|ASTRO_|LC_)/.test(key))
        .toSorted(),
    ],
  )
}

async function restore(archive: string): Promise<boolean> {
  if (!existsSync(archive)) {
    return false
  }

  const temporary = mkdtempSync(path.join(cache, 'restore-'))

  try {
    await new Bun.Archive(readFileSync(archive)).extract(temporary)

    if (!existsSync(path.join(temporary, 'index.html')) || !existsSync(path.join(temporary, 'zbsearch-index.json'))) {
      throw new Error('Missing site files')
    }

    // Replace the old output only after successful extraction so removed routes cannot survive a restore.
    rmSync(output, { recursive: true, force: true })
    renameSync(temporary, output)
    return true
  } catch (error) {
    console.warn('Could not restore the cached site. Rebuilding.', error)
    return false
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

// A partial copy must never look like an installed renderer in the checkout or in the cache.
function copyRenderer(source: string, destination: string): void {
  const parent = path.dirname(destination)

  mkdirSync(parent, { recursive: true })
  const temporary = mkdtempSync(path.join(parent, '.mpl-'))

  try {
    cpSync(source, temporary, { recursive: true })
    renameSync(temporary, destination)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

// Workers restores only the docs project's dependencies. Save the separate npm renderer alongside Astro's cache.
async function setupBuildRenderer(): Promise<void> {
  const installed = path.join(repoRoot, 'scripts/demos/node_modules')
  const key = buildInputKey(
    ['scripts/demos/package.json', 'scripts/demos/package-lock.json', 'scripts/demos/setup.ts'],
    [nodeVersion],
  )
  const cached = key && path.join(cache, 'mpl-' + key)

  if (cached && existsSync(cached) && !existsSync(installed)) {
    try {
      copyRenderer(cached, installed)
    } catch (error) {
      console.warn('Could not restore the renderer. Running setup.', error)
    }
  }

  await setupRenderer()

  if (cached && !existsSync(cached)) {
    try {
      copyRenderer(installed, cached)
    } catch (error) {
      console.warn('Could not cache the installed renderer.', error)
    }
  }
}

const key = siteKey()
const archive = key && path.join(cache, key + '.tar.gz')

if (archive && (await restore(archive))) {
  console.log('Restored the complete docs site from the Workers build cache.')
} else {
  await Promise.all([$`bun install --frozen-lockfile`.cwd(repoRoot), setupBuildRenderer()])
  await $`bun run build`.cwd(docsRoot)

  if (archive) {
    const temporary = archive + '.' + process.pid

    try {
      mkdirSync(cache, { recursive: true })
      const entries = Object.fromEntries(
        Array.from(files.scanSync({ cwd: output, dot: true, onlyFiles: true }), (name) => [
          name,
          readFileSync(path.join(output, name)),
        ]),
      )

      await Bun.Archive.write(temporary, entries, { compress: 'gzip', level: 1 })
      renameSync(temporary, archive)

      for (const name of readdirSync(cache)) {
        if (name.endsWith('.tar.gz') && name !== path.basename(archive)) {
          rmSync(path.join(cache, name), { force: true })
        }
      }
    } catch (error) {
      console.warn('Could not cache the completed site.', error)
    } finally {
      rmSync(temporary, { force: true })
    }
  }
}

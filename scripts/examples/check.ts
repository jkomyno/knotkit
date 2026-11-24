/**
 * Run every module README's standalone `## Use` snippet.
 *
 * The docs build type-checks these snippets through twoslash, which proves they
 * compile. Nothing proved they ran, so a snippet could import a factory that
 * throws on its own example input and every gate would stay green. This script
 * closes that gap for the snippets that are self-contained: it writes each one
 * to a scratch module, imports it, and fails on a throw.
 *
 * A snippet is standalone when it imports only `knotkit/*` and touches nothing
 * the module system cannot provide (no `process`, `eval`, `require`,
 * `import.meta`, and no test globals). A fence marked `ts continue` leans on a
 * binding an earlier snippet declared, so it is skipped here and type-checked by
 * the docs build with its setup hidden behind twoslash's `// ---cut---`.
 *
 * Usage: `bun run check:examples` (runs with the `@knotkit/source` condition).
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repositoryRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))))
const packagesRoot = join(repositoryRoot, 'packages')
const importSpecifier = /^\s*import\b[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/gm
const forbiddenGlobal = /\b(?:eval|Function|process|require|import\.meta|describe|it|expect|test)\s*[(.[]/
const placeholder = /^\s*\.\.\./m

/** Every fenced TypeScript block under a README's `## Use` heading, in order. */
function useSnippets(readme: string): string[] {
  const section = /^## Use\s*$([\s\S]*?)(?=^## )/m.exec(readme)?.[1]

  if (section === undefined) {
    return []
  }

  return [...section.matchAll(/^```ts([^\n]*)\n([\s\S]*?)^```/gm)]
    .filter((match) => !/\bcontinue\b/.test(match[1] ?? ''))
    .map((match) => (match[2] ?? '').trimEnd())
}

/** Whether a snippet is a whole program: imports only knotkit, uses no ambient host. */
function isStandalone(snippet: string): boolean {
  const specifiers = [...snippet.matchAll(importSpecifier)].map((match) => match[1] ?? '')

  if (specifiers.length === 0 || specifiers.some((specifier) => !specifier.startsWith('knotkit/'))) {
    return false
  }

  return !forbiddenGlobal.test(snippet) && !placeholder.test(snippet)
}

const scratchRoot = join(repositoryRoot, 'node_modules', '.knotkit-examples')
rmSync(scratchRoot, { recursive: true, force: true })
mkdirSync(scratchRoot, { recursive: true })

const failures: string[] = []
let snippets = 0
let standalone = 0

const directories = [...new Bun.Glob('*/README.md').scanSync({ cwd: packagesRoot })].map((entry) => entry.split('/')[0])

for (const module of directories.toSorted()) {
  let readme: string
  try {
    readme = readFileSync(join(packagesRoot, module, 'README.md'), 'utf8')
  } catch {
    continue
  }

  const fences = useSnippets(readme)
  snippets += fences.length

  for (const [index, snippet] of fences.entries()) {
    if (!isStandalone(snippet)) {
      continue
    }

    standalone += 1
    const file = join(scratchRoot, `${module}-${index}.ts`)
    writeFileSync(file, `${snippet}\n`)

    try {
      await import(`${pathToFileURL(file).href}?v=${String(index)}`)
    } catch (error) {
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      failures.push(`${module} README.md ## Use snippet #${String(index + 1)}: ${message}`)
    }
  }
}

rmSync(scratchRoot, { recursive: true, force: true })

if (failures.length > 0) {
  console.error(`${failures.length} README example(s) failed to run:\n`)
  for (const failure of failures) {
    console.error(`  - ${failure}`)
  }
  process.exit(1)
}

console.log(`Ran ${String(standalone)} standalone README example(s) out of ${String(snippets)} compiled snippet(s)`)

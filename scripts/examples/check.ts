/** Run standalone module README examples with the @knotkit/source condition. */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { parseUseExamples } from './use-examples'

const repositoryRoot = dirname(dirname(dirname(fileURLToPath(import.meta.url))))
const packagesRoot = join(repositoryRoot, 'packages')
const importSpecifier = /^\s*import\b[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/gm
const forbiddenGlobal = /\b(?:eval|Function|process|require|import\.meta|describe|it|expect|test)\s*[(.[]/
const placeholder = /^\s*\.\.\./m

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

  const fences = parseUseExamples(readme).filter((snippet) => !snippet.continued)

  snippets += fences.length

  for (const [index, { code: snippet }] of fences.entries()) {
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

/**
 * Fails when the built site links to something it does not serve.
 *
 * The docs' whole claim is that a fact has an address, so a dead internal link
 * is a broken claim rather than a cosmetic defect: `llms.txt` points at `.md`
 * twins, module pages point at `/reference/knotkit/<name>/`, and the footer
 * points at every page's Markdown copy.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const dist = path.resolve(import.meta.dir, '../dist')

if (!existsSync(dist)) {
  console.error('No dist directory. Run `bun run build` first.')
  process.exit(1)
}

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const absolute = path.join(directory, entry)

    return statSync(absolute).isDirectory() ? walk(absolute) : [absolute]
  })
}

/** A URL path resolves if a file, or a directory holding one, exists for it. */
function resolves(urlPath: string): boolean {
  const candidates = [
    urlPath,
    path.join(urlPath, 'index.html'),
    `${urlPath}.html`,
    `${urlPath}.md`,
    `${urlPath}.txt`,
    `${urlPath}.json`,
    `${urlPath}.xml`,
  ]

  return candidates.some((candidate) => {
    const absolute = path.join(dist, candidate.replace(/^\//, ''))

    return existsSync(absolute) && statSync(absolute).isFile()
  })
}

/**
 * Repository paths a page may link to on GitHub: tracked files and the
 * directories that hold them. A link to an ignored or uncommitted file (a local
 * research note, say) is dead for every reader but the author.
 */
const repoRoot = path.resolve(import.meta.dir, '../../..')
const tracked = new Set<string>()

for (const file of execFileSync('git', ['ls-files'], { cwd: repoRoot, encoding: 'utf8' }).split('\n')) {
  const parts = file.split('/')

  for (let depth = 1; depth <= parts.length; depth += 1) {
    tracked.add(parts.slice(0, depth).join('/'))
  }
}

const repoLink = /^https:\/\/github\.com\/jkomyno\/knotkit\/(?:blob|tree)\/main\/(.+)$/

const htmlFiles = walk(dist).filter((file) => file.endsWith('.html'))
const broken = new Map<string, Set<string>>()
let checked = 0

for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8')
  const page = `/${path.relative(dist, file).replace(/(^|\/)index\.html$/, '$1')}`

  for (const match of html.matchAll(/href="([^"#?]+)[^"]*"/g)) {
    const href = match[1] ?? ''
    const repoPath = repoLink.exec(href)?.[1]

    if (repoPath !== undefined) {
      checked += 1

      if (!tracked.has(decodeURIComponent(repoPath).replace(/\/$/, ''))) {
        const pages = broken.get(href) ?? new Set<string>()

        pages.add(page)
        broken.set(href, pages)
      }

      continue
    }

    if (!href.startsWith('/') || href.startsWith('//')) {
      continue
    }

    checked += 1

    // `base` is not set, so a root-relative href is a path in dist.
    if (!resolves(decodeURIComponent(href))) {
      const pages = broken.get(href) ?? new Set<string>()

      pages.add(page)
      broken.set(href, pages)
    }
  }
}

if (broken.size === 0) {
  console.log(`Checked ${checked} internal links across ${htmlFiles.length} pages: none broken.`)
  process.exit(0)
}

console.error(`${broken.size} broken internal link target(s):\n`)

for (const [href, pages] of [...broken].toSorted()) {
  console.error(`  ${href}`)

  for (const page of [...pages].slice(0, 3)) {
    console.error(`    from ${page}`)
  }
}

process.exit(1)

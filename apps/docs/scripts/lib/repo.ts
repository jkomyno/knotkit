/**
 * Reads the documentation's only sources of truth: the capability records, the
 * package export map, the recorded benchmark timings, and the problem READMEs.
 *
 * Nothing in this module writes files. `scripts/generate.ts` turns the values
 * it returns into page content and data files.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

import { domainOf, type DomainId } from './domains'

export const docsRoot = path.resolve(import.meta.dir, '../..')
export const repoRoot = path.resolve(docsRoot, '../..')
export const packagesRoot = path.join(repoRoot, 'packages')
export const problemsRoot = path.join(repoRoot, 'problems')

const GitHubRoot = 'https://github.com/jkomyno/knotkit/blob/main'

export interface NotForEntry {
  readonly need: string
  readonly use: string
}

export interface FactoryRecord {
  readonly name: string
  readonly returns: string
  readonly kind: string | null
  readonly summary: string
  readonly complexity: Readonly<Record<string, string>>
  readonly mutates: boolean
  readonly throws: readonly string[]
}

export interface KindRecord {
  readonly value: string
  readonly factory: string
  readonly chooseWhen: string
  readonly cost: string
}

export interface SerializationRecord {
  readonly entrypoint: string
  readonly formats: readonly string[]
  readonly functions: readonly string[]
  readonly wireVersion: number
  readonly stability: string
}

export interface CapabilityRecord {
  readonly module: string
  readonly layer: string
  readonly oneLiner: string
  readonly solves: readonly string[]
  readonly notFor: readonly NotForEntry[]
  readonly factories: readonly FactoryRecord[]
  readonly kinds: readonly KindRecord[]
  readonly injects: readonly { readonly what: string; readonly as: string; readonly from: string }[]
  readonly serialization: SerializationRecord | null
  readonly errors: { readonly classes: readonly string[]; readonly codes: readonly string[] }
  readonly evidence: { readonly bench: string | null; readonly evaluations: string | null }
  readonly since: string
}

export interface FigureRecord {
  readonly src: string
  readonly alt: string
  readonly source: string
  /** The PNG's pixel size, read from its header, so a thumbnail reserves its box before it loads. */
  readonly width: number
  readonly height: number
}

export interface CatalogModule extends CapabilityRecord {
  readonly name: string
  readonly domain: DomainId
  /** The first TypeScript example under the module README's `## Use` heading. */
  readonly example: string | null
  /** Whether packages/<name>/demo.ts exists; its figures then render live instead of as README PNGs. */
  readonly demo: boolean
  readonly pageUrl: string
  readonly apiAnchor: string
  readonly readmeUrl: string
  readonly sourceUrl: string
  readonly wireEntry: string | null
  readonly sourceFile: string
  readonly benchmarkId: string | null
  readonly figures: readonly FigureRecord[]
  readonly demoCommand: string
}

export interface BenchmarkRow {
  readonly label: string
  readonly baseline: boolean
  readonly median: number
  readonly min: number
  readonly max: number
  readonly samples: readonly number[]
}

export interface BenchmarkWorkload {
  readonly title: string
  readonly detail: string
  readonly rows: readonly BenchmarkRow[]
}

export interface BenchmarkComparison {
  readonly id: string
  readonly title: string
  readonly workloads: readonly BenchmarkWorkload[]
}

export interface BenchmarkRecord {
  readonly runtime: string
  readonly machine: string
  readonly revision: string
  readonly repeats: number
  readonly repetitionLabel: string
  readonly comparisons: readonly BenchmarkComparison[]
}

export interface CatalogProblem {
  readonly name: string
  readonly title: string
  readonly summary: string
  readonly modules: readonly string[]
  readonly headline: string
  readonly figures: readonly FigureRecord[]
  /** Whether problems/<name>/demo.ts exists; its figures then render live instead of as README PNGs. */
  readonly demo: boolean
  readonly pageUrl: string
  readonly readmeUrl: string
  readonly benchmarkAnchorUrl: string
  readonly resultLinks: readonly { readonly label: string; readonly url: string }[]
  /** The root script that draws this problem's figures; `null` when the package ships no demo.ts. */
  readonly demoCommand: string | null
}

export interface Catalog {
  readonly packageName: string
  readonly packageVersion: string
  readonly repoRoot: string
  readonly modules: readonly CatalogModule[]
  readonly benchmarks: BenchmarkRecord
  readonly problems: readonly CatalogProblem[]
}

/**
 * The first fenced TypeScript block under a README's `## Use` heading: the
 * example the module page opens with.
 */
function readUseExample(readmePath: string): string | null {
  if (!existsSync(readmePath)) {
    return null
  }

  const readme = readFileSync(readmePath, 'utf8')
  const section = /^## Use\s*$([\s\S]*?)(?=^## )/m.exec(readme)?.[1]
  const code = section === undefined ? undefined : /^```ts\n([\s\S]*?)^```/m.exec(section)?.[1]

  return code === undefined ? null : code.trimEnd()
}

/**
 * Problem READMEs that open with their package name get a readable title.
 * Every other title is the README's own H1.
 */
const problemTitles: Readonly<Record<string, string>> = {
  'metric-tsp': 'Metric TSP',
  'min-cut': 'Minimum cut',
  mst: 'Minimum spanning tree',
  'nearest-neighbors': 'Nearest neighbors',
  'road-network': 'Road network routing',
  tsp: 'Traveling salesperson',
  'word-ladder': 'Word ladder',
}

/** The two module pages written by hand; every other module page is generated. */
export const handwrittenModulePages = new Set(['heap', 'sorted-merge'])

const comparisonAliases: Readonly<Record<string, string>> = {
  trie: 'segmented-trie',
}

export function readExportMap(): { name: string; entry: string; wireEntry: string | null }[] {
  const manifest = JSON.parse(readFileSync(path.join(packagesRoot, 'package.json'), 'utf8')) as {
    exports: Record<string, string | Record<string, string>>
  }

  const modules: { name: string; entry: string; wireEntry: string | null }[] = []
  const byName = new Map<string, { name: string; entry: string; wireEntry: string | null }>()

  for (const [subpath, target] of Object.entries(manifest.exports)) {
    if (subpath === '.' || subpath === './package.json' || subpath === './capabilities.json') {
      continue
    }

    if (typeof target !== 'object' || !('@knotkit/source' in target)) {
      continue
    }

    const source = target['@knotkit/source']
    // `./wire` is a module whose main entrypoint *is* the wire format. The `/wire`
    // suffix below means a second entrypoint, not that module.
    const wire = subpath !== './wire' && subpath.endsWith('/wire')
    const name = subpath.slice(2).replace(/\/wire$/, '')
    const existing = byName.get(name)

    if (existing) {
      if (wire) {
        existing.wireEntry = source
      }

      continue
    }

    const record = { name, entry: wire ? '' : source, wireEntry: wire ? source : null }
    byName.set(name, record)
    modules.push(record)
  }

  return modules.toSorted((left, right) => left.name.localeCompare(right.name))
}

/**
 * Maps every public subpath to the source file that implements it, so a Vite
 * island can import the structure it demonstrates instead of a copy.
 */
export function readExportAliases(): Record<string, string> {
  const manifest = JSON.parse(readFileSync(path.join(packagesRoot, 'package.json'), 'utf8')) as {
    exports: Record<string, string | Record<string, string>>
  }

  const aliases: Record<string, string> = {}

  for (const [subpath, target] of Object.entries(manifest.exports)) {
    if (typeof target !== 'object' || !('@knotkit/source' in target)) {
      continue
    }

    const specifier = subpath === '.' ? 'knotkit' : `knotkit/${subpath.slice(2)}`
    aliases[specifier] = path.join(packagesRoot, target['@knotkit/source'])
  }

  return aliases
}

export function readCapabilities(): { version: string; modules: CapabilityRecord[] } {
  const index = JSON.parse(readFileSync(path.join(packagesRoot, 'capabilities.json'), 'utf8')) as {
    version: string
    modules: CapabilityRecord[]
  }

  return { version: index.version, modules: index.modules }
}

export function readBenchmarks(): BenchmarkRecord {
  const raw = JSON.parse(readFileSync(path.join(repoRoot, 'docs/benchmarks/results.json'), 'utf8')) as {
    runtime: string
    machine: string
    revision: string
    repeats: number
    repetitionLabel: string
    comparisons: {
      id: string
      title: string
      workloads: {
        title: string
        detail: string
        rows: { label: string; baseline: boolean; milliseconds: number[] }[]
      }[]
    }[]
  }

  return {
    runtime: raw.runtime,
    machine: raw.machine,
    revision: raw.revision,
    repeats: raw.repeats,
    repetitionLabel: raw.repetitionLabel,
    comparisons: raw.comparisons.map((comparison) => ({
      id: comparison.id,
      title: comparison.title,
      workloads: comparison.workloads.map((workload) => ({
        title: workload.title,
        detail: workload.detail,
        rows: workload.rows.map((row) => {
          const sorted = row.milliseconds.toSorted((left, right) => left - right)
          return {
            label: row.label,
            baseline: row.baseline,
            median: sorted[Math.floor(sorted.length / 2)] ?? 0,
            min: sorted[0] ?? 0,
            max: sorted.at(-1) ?? 0,
            samples: row.milliseconds,
          }
        }),
      })),
    })),
  }
}

/**
 * A PNG's pixel size, read from the IHDR chunk at offset 16, so a page can size
 * an <img> before the file arrives.
 */
function readPngSize(file: string): { width: number; height: number } {
  const header = readFileSync(file).subarray(0, 24)
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
}

/**
 * Reads every `![alt](figures/…)` reference in a README so a copied figure
 * keeps the caption the repository already writes for it.
 */
function readFigures(directory: string, readmeName: string, publicPrefix: string): FigureRecord[] {
  const readmePath = path.join(directory, readmeName)
  const figuresDirectory = path.join(directory, 'figures')

  if (!existsSync(readmePath) || !existsSync(figuresDirectory)) {
    return []
  }

  const readme = readFileSync(readmePath, 'utf8')
  const source = path.relative(repoRoot, figuresDirectory).split(path.sep).join('/')
  const figures: FigureRecord[] = []
  const seen = new Set<string>()

  for (const match of readme.matchAll(/!\[([^\]]*)\]\((?:\.\/)?figures\/([^)\s]+)\)/g)) {
    const [, alt, file] = match

    if (file === undefined || seen.has(file)) {
      continue
    }

    seen.add(file)
    figures.push({
      src: `${publicPrefix}/${file}`,
      alt: alt ?? '',
      source,
      ...readPngSize(path.join(figuresDirectory, file)),
    })
  }

  return figures
}

function stripMarkdownLinks(cell: string): string {
  return cell
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .trim()
}

function readProblemIndex(): Map<
  string,
  { title: string; summary: string; headline: string; modules: string[]; links: { label: string; url: string }[] }
> {
  const readme = readFileSync(path.join(problemsRoot, 'README.md'), 'utf8')
  const entries = new Map<
    string,
    { title: string; summary: string; headline: string; modules: string[]; links: { label: string; url: string }[] }
  >()

  for (const line of readme.split('\n')) {
    if (!line.startsWith('| [')) {
      continue
    }

    const cells = line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim())
    const nameCell = cells[0] ?? ''
    const modulesCell = cells[1] ?? ''
    const headlineCell = cells[2] ?? ''
    const resultsCell = cells[3] ?? ''
    const name = /\[`?([^`\]]+)`?\]/.exec(nameCell)?.[1]

    if (name === undefined) {
      continue
    }

    const links: { label: string; url: string }[] = []
    for (const match of resultsCell.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)) {
      links.push({ label: match[1] ?? '', url: match[2] ?? '' })
    }

    entries.set(name, {
      title: name,
      summary: '',
      headline: stripMarkdownLinks(headlineCell),
      modules: [...modulesCell.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '').filter(Boolean),
      links,
    })
  }

  return entries
}

function readLeadingParagraph(readmePath: string): { title: string; summary: string } {
  if (!existsSync(readmePath)) {
    return { title: '', summary: '' }
  }

  const readme = readFileSync(readmePath, 'utf8')
  const lines = readme.split('\n')
  const titleLine = lines.find((line) => line.startsWith('# '))
  const body: string[] = []
  let started = false

  for (const line of lines) {
    if (!started) {
      started = line.startsWith('# ')
      continue
    }

    if (line.startsWith('## ')) {
      break
    }

    if (line.trim() === '') {
      if (body.length > 0) {
        break
      }

      continue
    }

    body.push(line.trim())
  }

  return { title: (titleLine ?? '').replace(/^#\s+/, '').trim(), summary: body.join(' ') }
}

export function readProblems(): CatalogProblem[] {
  const index = readProblemIndex()
  const problems: CatalogProblem[] = []

  for (const directory of readdirSync(problemsRoot).toSorted()) {
    if (directory === 'README.md' || !statSync(path.join(problemsRoot, directory)).isDirectory()) {
      continue
    }

    const entry = index.get(directory)

    // `problems/README.md` is the index; a directory it does not list is not one
    // of the published, benchmarked workloads.
    if (entry === undefined) {
      continue
    }

    const leading = readLeadingParagraph(path.join(problemsRoot, directory, 'README.md'))
    const demo = existsSync(path.join(problemsRoot, directory, 'demo.ts'))

    problems.push({
      name: directory,
      title: problemTitles[directory] ?? (leading.title === '' ? directory : leading.title.replaceAll('`', '')),
      summary: leading.summary,
      modules: entry.modules,
      headline: entry.headline,
      figures: readFigures(path.join(problemsRoot, directory), 'README.md', `/figures/problems/${directory}`),
      demo,
      pageUrl: `/problems/${directory}/`,
      readmeUrl: `${GitHubRoot}/problems/${directory}/README.md`,
      benchmarkAnchorUrl: `${GitHubRoot}/problems/${directory}/README.md#benchmarks`,
      resultLinks: entry.links.map((link) => ({
        label: link.label,
        url: link.url.startsWith('./') ? `${GitHubRoot}/problems/${directory}/${link.url.slice(2)}` : link.url,
      })),
      demoCommand: demo ? `bun run demo:problem:${directory}` : null,
    })
  }

  return problems
}

export function buildCatalog(): Catalog {
  const capabilities = readCapabilities()
  const benchmarks = readBenchmarks()
  const problems = readProblems()
  const benchmarkIds = new Set(benchmarks.comparisons.map((comparison) => comparison.id))
  const modules: CatalogModule[] = []

  for (const exported of readExportMap()) {
    const record = capabilities.modules.find((candidate) => candidate.module === `knotkit/${exported.name}`)

    if (record === undefined) {
      throw new Error(`No capability record for ${exported.name}; run \`bun --bun run capabilities:build\` first.`)
    }

    const comparisonId = comparisonAliases[exported.name] ?? exported.name

    modules.push({
      ...record,
      name: exported.name,
      domain: domainOf(exported.name),
      example: readUseExample(path.join(packagesRoot, exported.name, 'README.md')),
      demo: existsSync(path.join(packagesRoot, exported.name, 'demo.ts')),
      pageUrl: `/modules/${exported.name}/`,
      apiAnchor: `/reference/knotkit/${exported.name}/`,
      readmeUrl: `${GitHubRoot}/packages/${exported.name}/README.md`,
      sourceUrl: `${GitHubRoot}/packages/${exported.name}/src`,
      wireEntry: exported.wireEntry === null ? null : `knotkit/${exported.name}/wire`,
      sourceFile: path.join(packagesRoot, exported.entry),
      benchmarkId: benchmarkIds.has(comparisonId) ? comparisonId : null,
      figures: readFigures(path.join(packagesRoot, exported.name), 'README.md', `/figures/packages/${exported.name}`),
      demoCommand: `bun run demo:${exported.name}`,
    })
  }

  return {
    packageName: 'knotkit',
    packageVersion: capabilities.version,
    repoRoot,
    modules,
    benchmarks,
    problems,
  }
}

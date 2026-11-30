import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { isDocumentedModule } from '../../../scripts/package-modules'
import manifest from '../../../packages/package.json'
import catalog from '../src/data/catalog.json'
import { guides, guideVariants, variantFile } from '../src/guides/catalog'
import { docsRoot, packagesRoot, repoRoot } from './lib/repo'

const dist = path.join(docsRoot, 'dist')
const bundles = ['llms-full.txt', 'llms-small.txt'].map((name) => ({
  name,
  text: readFileSync(path.join(dist, name), 'utf8'),
}))

function typeScriptFences(page: string): string[] {
  return Array.from(page.matchAll(/^```ts\n([\s\S]*?)\n```$/gm), (match) => match[1])
}

for (const { slug, title, component } of guides) {
  const files = component === undefined ? guideVariants.map((variant) => variantFile(slug, variant)) : [`${slug}.ts`]
  const sources = files.map((file) => readFileSync(path.join(docsRoot, 'src/guides', file), 'utf8').trimEnd())
  const twin = `guides/${slug}.md`
  const page = readFileSync(path.join(dist, twin), 'utf8')

  assert.deepEqual(typeScriptFences(page), sources, `${twin}: exported TypeScript differs from the guide sources`)

  for (const { name, text } of bundles) {
    const heading = `\n# ${title}\n`
    const start = text.indexOf(heading)

    assert.ok(start >= 0, `${name}: missing guide ${slug}`)
    const end = text.indexOf('\n# ', start + heading.length)
    const section = text.slice(start, end < 0 ? undefined : end)

    assert.deepEqual(
      typeScriptFences(section),
      sources,
      `${name}: exported TypeScript differs from the source of guide ${slug}`,
    )
  }
}

for (const module of catalog.modules) {
  if (module.errors.codes.length === 0) {
    continue
  }

  const twin = `modules/${module.name}.md`
  const page = readFileSync(path.join(dist, twin), 'utf8')
  const heading = `\n# ${module.module}\n`
  const surfaces = [
    { name: twin, text: page },
    ...bundles.map(({ name, text }) => ({
      name,
      text: text.split(heading)[1]?.split('\n# ')[0] ?? '',
    })),
  ]

  for (const { name, text } of surfaces) {
    const section = /(?:^|\s)## Errors\s+([\s\S]*?)(?=\s## |$)/.exec(text)?.[1] ?? ''

    for (const code of module.errors.codes) {
      assert.ok(section.includes('`' + code + '`'), `${name}: missing individual error code ${module.module}/${code}`)
    }
  }
}

const entries: { name: string; stub: string }[] = await Bun.file(path.join(docsRoot, 'typedoc.entries.json')).json()
const expectedEntries = Object.entries(manifest.exports).flatMap(([subpath, target]) =>
  typeof target !== 'string' && '@knotkit/source' in target && isDocumentedModule(`knotkit/${subpath.slice(2)}`)
    ? [{ name: `knotkit/${subpath.slice(2)}`, source: target['@knotkit/source'] }]
    : [],
)

assert.deepEqual(entries.map(({ name }) => name).toSorted(), expectedEntries.map(({ name }) => name).toSorted())

for (const { name, source } of expectedEntries) {
  const expected = path.join(packagesRoot, source).split(path.sep).join('/')

  assert.ok(existsSync(expected), `${name}: missing manifest source ${source}`)
  const entry = entries.find((candidate) => candidate.name === name)

  assert.ok(entry, `Missing TypeDoc entry for ${name}`)
  const stub = readFileSync(path.join(docsRoot, entry.stub), 'utf8')

  assert.ok(
    stub.includes(`\nexport * from ${JSON.stringify(expected)}\n`),
    `${name}: TypeDoc points outside its manifest source`,
  )
}

let figures = 0

for (const item of [...catalog.modules, ...catalog.problems]) {
  for (const figure of item.figures) {
    const original = readFileSync(path.join(repoRoot, figure.source, path.basename(figure.src)))
    const published = readFileSync(path.join(dist, figure.src))

    assert.ok(published.equals(original), `${figure.src}: built figure differs from the repository PNG`)
    figures += 1
  }
}

console.log(
  `Checked ${guides.length} guides on three export surfaces, ${entries.length} TypeDoc sources, and ${figures} PNGs.`,
)

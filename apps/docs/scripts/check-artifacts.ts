import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import manifest from '../../../packages/package.json'
import catalog from '../src/data/catalog.json'
import { guides } from '../src/guides/catalog'
import { docsRoot, packagesRoot, repoRoot } from './lib/repo'

const dist = path.join(docsRoot, 'dist')
const bundles = ['llms-full.txt', 'llms-small.txt'].map((name) => ({
  name,
  text: readFileSync(path.join(dist, name), 'utf8'),
}))

function typeScriptFence(page: string, label: string): string {
  const code = /^```ts\n([\s\S]*?)\n```$/m.exec(page)?.[1]
  assert.ok(code !== undefined, `${label}: missing TypeScript code fence`)
  return code
}

// Starlight's bundle renderer can add blank lines between Expressive Code blocks.
function codeLines(code: string): string[] {
  return code.split('\n').filter((line) => line.trim() !== '')
}

for (const { slug, title } of guides) {
  const source = readFileSync(path.join(docsRoot, 'src/guides', `${slug}.ts`), 'utf8').trimEnd()
  const twin = `guides/${slug}.md`
  const page = readFileSync(path.join(dist, twin), 'utf8')
  assert.equal(typeScriptFence(page, twin), source, `${twin}: exported TypeScript differs from the guide source`)

  for (const { name, text } of bundles) {
    const heading = `\n# ${title}\n`
    const start = text.indexOf(heading)
    assert.ok(start >= 0, `${name}: missing guide ${slug}`)
    const end = text.indexOf('\n# ', start + heading.length)
    const section = text.slice(start, end < 0 ? undefined : end)
    assert.deepEqual(
      codeLines(typeScriptFence(section, `${name} guide ${slug}`)),
      codeLines(source),
      `${name}: exported TypeScript differs from the source of guide ${slug}`,
    )
  }
}

const entries: { name: string; stub: string }[] = await Bun.file(path.join(docsRoot, 'typedoc.entries.json')).json()
const expectedEntries = Object.entries(manifest.exports).flatMap(([subpath, target]) =>
  typeof target !== 'string' && '@knotkit/source' in target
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

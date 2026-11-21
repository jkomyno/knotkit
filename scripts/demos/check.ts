import assert from 'node:assert/strict'
import rootManifest from '../../package.json' with { type: 'json' }
import { catalog, loadDemo } from './catalog'
import { comparisonTable } from './comparison'
import { setupRenderer } from './setup'

await setupRenderer()
const { renderImage, renderTerminalPlot } = await import('./render')
const entries = await catalog()
const root = new URL('../../', import.meta.url)

for (const entry of entries) {
  const { command } = entry
  assert(Object.hasOwn(rootManifest.scripts, command), `Missing root script ${command}`)

  const process = Bun.spawn(['bun', 'run', '--silent', command, '--no-input'], {
    cwd: Bun.fileURLToPath(root),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [exitCode, stdout, stderr] = await Promise.all([
    process.exited,
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
  ])
  assert.equal(exitCode, 0, `${command} failed: ${stderr}`)
  assert(!stdout.includes('\u001b'), `${command} emitted escape sequences to redirected stdout`)
  assert.equal(stderr, '', `${command} emitted diagnostics in a plain run`)

  const demo = await loadDemo(entry)
  const { summary, figures } = await demo.build()
  assert(summary.length > 0 && figures.length > 0, `${command} needs a result and a figure`)
  assert.equal(stdout.trimEnd(), summary.join('\n'), `${command} changed its default result between runs`)
  if (command === 'demo:disjoint-set') {
    const [figure] = figures
    assert('plots' in figure)
    const lines = renderTerminalPlot(figure.plots[0], 79)
    assert(
      lines.some((line) => /^\s+0 ┤/.test(line)),
      'The terminal plot must label the vertical zero tick',
    )
    const xAxis = lines.findIndex((line) => line.trimStart().startsWith('└'))
    assert.match(lines[xAxis + 1], /^\s+0\s+.*\s+10$/)
    const swatches = lines.filter((line) =>
      /⠿.*(?:Remaining components|Successful unions|Already connected)/.test(line),
    )
    assert.equal(
      new Set(swatches.map((line) => line.trimStart().slice(0, 5))).size,
      3,
      'Series must have distinct legend colors',
    )
  }
  const readme = await Bun.file(new URL('README.md', entry.directory)).text()
  assert(new RegExp(`bun run ${command}(?=[\\s\`]|$)`).test(readme), `README must advertise ${command}`)
  for (const figure of figures) {
    if ('metrics' in figure) {
      const wide = comparisonTable(figure, 79)
      const narrow = comparisonTable(figure, 36)
      assert.equal(wide.length, figure.rows.length + 1)
      for (const [index, { method, values }] of figure.rows.entries()) {
        assert.deepEqual(wide[index + 1].trim().split(/ {2,}/), [method, ...values.map(({ label }) => label)])
        assert.equal(narrow[index * 3], method)
        for (const [metric, { label }] of values.entries()) {
          assert.equal(narrow[index * 3 + metric + 1].trim(), `${figure.metrics[metric].title}  ${label}`)
        }
      }
    }
    const relative = `figures/${figure.id}.png`
    assert(readme.includes(`./${relative}`), `README must link ${command} ${relative}`)
    const file = Bun.file(new URL(relative, entry.directory))
    assert(await file.exists(), `Missing ${command} ${relative}. Run bun run demo:figures.`)
    assert.deepEqual(
      await file.bytes(),
      renderImage(figure),
      `${command} ${relative} drifted. Run bun run demo:figures ${command}.`,
    )
  }
}

console.log(`Verified ${entries.length} demo commands, README links, and reproducible figures.`)

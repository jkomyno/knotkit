import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import rootManifest from '../../package.json' with { type: 'json' }
import { readmeFigurePaths } from '../readme-figures'
import { catalog, demoOwners, loadDemo } from './catalog'
import { comparisonTable } from './comparison'
import type { Figure } from './types'

const {
  values: { 'no-render': noRender },
} = parseArgs({ args: Bun.argv.slice(2), options: { 'no-render': { type: 'boolean' } } })

function foregroundAtSwatch(line: string): string | undefined {
  const prefix = line.slice(0, line.indexOf('⠿'))
  let foreground: string | undefined
  for (const sequence of prefix.split('\u001b[').slice(1)) {
    const sgr = /^([\d;]*)m/.exec(sequence)
    if (sgr === null) {
      continue
    }
    const codes = sgr[1].split(';').map(Number)
    for (let index = 0; index < codes.length; index++) {
      const code = codes[index]
      if (code === 38 || code === 48 || code === 58) {
        const mode = codes[index + 1]
        const components = mode === 5 ? 1 : mode === 2 ? 3 : 0
        const end = index + 2 + components
        if (components === 0 || end > codes.length) {
          break
        }
        if (code === 38) {
          foreground = codes.slice(index + 2, end).join(';')
        }
        index = end - 1
      } else if (code === 0 || code === 39) {
        foreground = undefined
      } else if (code >= 30 && code <= 37) {
        foreground = String(code - 30)
      } else if (code >= 90 && code <= 97) {
        foreground = String(code - 82)
      }
    }
  }
  return foreground
}

function checkTerminalPlot(lines: readonly string[]): void {
  assert(
    lines.some((line) => /^\s+0 ┤/.test(line)),
    'The terminal plot must label the vertical zero tick',
  )
  const xAxis = lines.findIndex((line) => line.trimStart().startsWith('└'))
  assert.match(lines[xAxis + 1], /^\s+0\s+.*\s+10$/)
  const colors = ['Remaining components', 'Successful unions', 'Already connected'].map((label) => {
    const swatch = lines.find((line) => Bun.stripANSI(line).trim() === `⠿ ${label}`)
    assert(swatch !== undefined, `Missing legend swatch for ${label}`)
    const color = foregroundAtSwatch(swatch)
    assert(color !== undefined, `Missing legend color for ${label}`)
    return color
  })
  assert.equal(new Set(colors).size, colors.length, 'Series must have distinct legend colors')
}

const owners = await demoOwners()
const entries = await catalog(owners)
const commands = new Set(entries.map(({ command }) => command))
const scripts = new Set(
  Object.keys(rootManifest.scripts).filter(
    (name) => name.startsWith('demo:') && name !== 'demo:setup' && name !== 'demo:figures',
  ),
)
assert.deepEqual(scripts, commands, 'Root demo scripts must match owners with demo.ts')

const root = new URL('../../', import.meta.url)
const png = new Bun.Glob('figures/*.png')
const demos = []

for (const entry of owners) {
  const { command, directory } = entry
  const readme = await Bun.file(new URL('README.md', directory)).text()
  const linked = readmeFigurePaths(readme)
  const onDisk = new Set<string>()
  for await (const path of png.scan({ cwd: Bun.fileURLToPath(directory), dot: true })) {
    onDisk.add(`./${path}`)
  }
  let figures: readonly Figure[] = []
  if (commands.has(command)) {
    assert(new RegExp(`bun run ${command}(?=[\\s\`]|$)`).test(readme), `README must advertise ${command}`)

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
    const result = await demo.build()
    figures = result.figures
    assert(result.summary.length > 0 && figures.length > 0, `${command} needs a result and a figure`)
    assert.equal(stdout.trimEnd(), result.summary.join('\n'), `${command} changed its default result between runs`)
    demos.push({ entry, figures })
  }

  const built = new Set(figures.map(({ id }) => `./figures/${id}.png`))
  assert.deepEqual(linked, built, `${command} README figure links must match default build output`)
  assert.deepEqual(onDisk, built, `${command} PNG files must match default build output`)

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
  }
}

console.log(`Verified ${commands.size} demo commands and figure paths for ${owners.length} owners.`)
if (!noRender) {
  const { requireRenderer } = await import('./setup')
  await requireRenderer()
  const { renderImage, renderTerminalPlot } = await import('./render')
  for (const {
    entry: { command, directory },
    figures,
  } of demos) {
    if (command === 'demo:disjoint-set') {
      const [figure] = figures
      assert('plots' in figure)
      checkTerminalPlot(renderTerminalPlot(figure.plots[0], 79))
    }
    for (const figure of figures) {
      const relative = `figures/${figure.id}.png`
      const file = Bun.file(new URL(relative, directory))
      assert.deepEqual(
        await file.bytes(),
        renderImage(figure),
        `${command} ${relative} drifted. Run bun run demo:figures ${command}.`,
      )
    }
  }
  console.log('Verified terminal plot layout and reproducible figure bytes.')
}

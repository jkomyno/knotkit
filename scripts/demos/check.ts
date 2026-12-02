import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import rootManifest from '../../package.json' with { type: 'json' }
import { readmeFigurePaths } from '../readme-figures'
import { catalog, demoOwners, loadDemo } from './catalog'
import { comparisonTable } from './comparison'
import type { DemoInput, DemoValues, Figure, Plot } from './types'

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

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function checkPlot(plot: Plot, where: string): void {
  assert(plot.title.trim() !== '', `${where} plot needs a title`)
  assert(plot.xLabel.trim() !== '', `${where} plot needs an x label`)
  assert(plot.yLabel.trim() !== '', `${where} plot needs a y label`)
  assert(plot.series.length > 0, `${where} plot needs at least one series`)

  for (const { label, x, y } of plot.series) {
    assert(label.trim() !== '', `${where} series needs a label`)
    assert(x.length > 0, `${where} series ${label} must not be empty`)
    assert.equal(x.length, y.length, `${where} series ${label} x and y lengths must match`)
    assert(
      x.every(Number.isFinite) && y.every(Number.isFinite),
      `${where} series ${label} must contain only finite numbers`,
    )
  }
}

function checkFigure(figure: Figure, where: string): void {
  assert(figure.id.trim() !== '', `${where} figure needs an id`)

  if ('plots' in figure) {
    assert(figure.plots.length > 0, `${where} figure needs at least one plot`)

    for (const plot of figure.plots) {
      checkPlot(plot, where)
    }

    return
  }

  assert(figure.rows.length > 0, `${where} comparison needs rows`)

  for (const metric of figure.metrics) {
    assert(metric.title.trim() !== '', `${where} comparison metric needs a title`)

    if ('plot' in metric) {
      checkPlot(metric.plot, where)
    }
  }

  for (const { method, values } of figure.rows) {
    assert(method.trim() !== '', `${where} comparison row needs a method`)

    for (const { value, label } of values) {
      assert(Number.isFinite(value) && label.trim() !== '', `${where} ${method} needs finite labelled values`)
    }
  }
}

/** Every input at its default, then each input alone at a different bound or option. */
function inputSweep(inputs: readonly DemoInput[]): readonly DemoValues[] {
  const defaults: DemoValues = Object.fromEntries(inputs.map((input) => [input.id, input.value]))
  const sweep: DemoValues[] = [defaults]

  for (const input of inputs) {
    const ends = input.kind === 'range' ? [input.min, input.max] : input.options.map(({ value }) => value)

    for (const value of ends) {
      if (value !== input.value) {
        sweep.push({ ...defaults, [input.id]: value })
      }
    }
  }

  return sweep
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
    const again = await demo.build()

    assert.deepEqual(again.figures, figures, `${command} figure data changed between builds`)
    assert(result.summary.length > 0 && figures.length > 0, `${command} needs a result and a figure`)
    assert.equal(stdout.trimEnd(), result.summary.join('\n'), `${command} changed its default result between runs`)

    for (const input of demo.inputs ?? []) {
      assert(/^[a-z][a-zA-Z]*$/.test(input.id), `${command} input id ${input.id} must be a camelCase word`)

      if (input.kind === 'range') {
        assert(input.min <= input.value && input.value <= input.max, `${command} ${input.id} default is out of range`)
      } else {
        assert(
          input.options.some(({ value }) => value === input.value),
          `${command} ${input.id} default is no option`,
        )
      }
    }

    for (const [index, values] of inputSweep(demo.inputs ?? []).entries()) {
      const swept = await demo.build(values)

      if (index === 0) {
        assert.deepEqual(swept, result, `${command} build() must equal build() with every input at its default`)
      } else {
        assert.notDeepStrictEqual(
          swept.figures,
          figures,
          `${command} ignores an input: ${JSON.stringify(values)} draws the default figures`,
        )
      }

      assert.deepEqual(
        swept.figures.map(({ id }) => id),
        figures.map(({ id }) => id),
        `${command} inputs must not change which figures it draws`,
      )

      for (const figure of swept.figures) {
        checkFigure(figure, `${command} ${figure.id} at ${JSON.stringify(values)}`)
      }
    }

    demos.push({ entry, figures })
  }

  const built = new Set(figures.map(({ id }) => `./figures/${id}.png`))

  assert.deepEqual(linked, built, `${command} README figure links must match default build output`)
  assert.deepEqual(onDisk, built, `${command} PNG files must match default build output`)

  for (const figure of figures) {
    checkFigure(figure, `${command} ${figure.id}`)
    const relative = `figures/${figure.id}.png`
    const bytes = await Bun.file(new URL(relative, directory)).bytes()

    assert(bytes.length > PNG_MAGIC.length, `${command} ${relative} is empty`)
    assert.deepEqual([...bytes.subarray(0, PNG_MAGIC.length)], PNG_MAGIC, `${command} ${relative} is not a PNG`)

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

for (const index of ['README.md', 'packages/README.md', 'problems/README.md']) {
  const url = new URL(index, root)
  const markdown = await Bun.file(url).text()

  for (const [, target] of markdown.matchAll(/\]\((\.[^)\s]*\.png)\)/g)) {
    assert(await Bun.file(new URL(target, url)).exists(), `${index} links a missing figure ${target}`)
  }
}

console.log(`Verified ${commands.size} demo commands and figure paths for ${owners.length} owners.`)

if (!noRender) {
  const { requireRenderer } = await import('./setup')

  await requireRenderer()
  const { renderImage, renderTerminalPlot } = await import('./render')
  const stale: string[] = []

  for (const {
    entry: { command, directory },
    figures,
  } of demos) {
    for (const figure of figures) {
      const rendered = renderImage(figure)

      assert.deepEqual(
        [...rendered.subarray(0, PNG_MAGIC.length)],
        PNG_MAGIC,
        `${command} ${figure.id} did not render a PNG`,
      )
      assert.deepEqual(renderImage(figure), rendered, `${command} ${figure.id} renders differently twice`)
      const committed = await Bun.file(new URL(`figures/${figure.id}.png`, directory)).bytes()

      if (!Bun.deepEquals(committed, rendered)) {
        stale.push(`${command} figures/${figure.id}.png: run bun run demo:figures ${command}`)
      }

      if ('plots' in figure) {
        for (const plot of figure.plots) {
          renderTerminalPlot(plot, 79)
        }
      }
    }

    if (command === 'demo:disjoint-set') {
      const [figure] = figures

      assert('plots' in figure)
      checkTerminalPlot(renderTerminalPlot(figure.plots[0], 79))
    }
  }

  assert.deepEqual(stale, [], `Committed figures differ from a fresh render:\n${stale.join('\n')}`)
  console.log('Verified figure rendering, committed figure bytes, and terminal plot layout.')
}

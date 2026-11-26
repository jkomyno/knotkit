import { parseArgs } from 'node:util'
import { intro, isCancel, select } from '@clack/prompts'
import { catalog, loadDemo } from './catalog'
import { comparisonTable } from './comparison'
import { imageProtocol, inlineImage } from './inline-image'
import { setupRenderer } from './setup'
import type { Demo } from './types'

const { stdin, stdout, stderr, env } = process
const interactive = stdin.isTTY && stdout.isTTY && stderr.isTTY && env.TERM !== 'dumb'
const colorDepth = stdout.isTTY ? stdout.getColorDepth() : 1
const columns = Math.min(stdout.columns ?? 0, 96)
const coloredPlot =
  stdout.isTTY && colorDepth >= 4 && columns >= 36 && env.NO_COLOR === undefined && env.TERM !== 'dumb'

async function run(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      'no-input': { type: 'boolean' },
      'text-plot': { type: 'boolean' },
    },
  })
  const [command] = positionals

  if (values.help) {
    console.log(
      `Usage: bun run ${command ?? 'demo'} [--no-input] [--text-plot]\nRun a local Knotkit demo. Use --text-plot for terminal charts and comparison tables.`,
    )
    return
  }

  if (positionals.length > 1) {
    throw new Error('Pass a single demo name. See bun run demo --help.')
  }

  const entries = await catalog()
  const prompt = interactive && !values['no-input']

  let selection = command

  if (selection === undefined) {
    if (!prompt) {
      console.log(entries.map((entry) => `bun run ${entry.command}`).join('\n'))
      return
    }

    const picked = await select({
      message: 'Choose a Knotkit demo',
      options: entries.map((entry) => ({ value: entry.command, label: entry.command.slice(5) })),
      maxItems: 12,
      output: stderr,
    })

    if (isCancel(picked)) {
      return
    }

    selection = picked
  }

  const entry = entries.find(({ command: name }) => name === selection)

  if (entry === undefined) {
    throw new Error(`Unknown demo ${selection}. Run bun run demo --no-input to list demos.`)
  }

  const demo = await loadDemo(entry)
  const build = prompt ? await chooseScenario(demo) : demo.build

  if (build === undefined) {
    return
  }

  const { summary, figures } = await build()

  if (stdout.isTTY) {
    console.log(`\nKnotkit / ${demo.title}\n${wrap(demo.context, columns)}\n`)
    console.log(summary.map((line) => wrap(line, columns)).join('\n'))
  } else {
    console.log(summary.join('\n'))
  }

  const figure = figures[0]
  const protocol = values['text-plot'] || (stdout.rows ?? 0) < 16 ? undefined : imageProtocol(env)

  if ('metrics' in figure && stdout.isTTY && (!coloredPlot || protocol === undefined || columns < 76)) {
    console.log('\n' + comparisonTable(figure, columns).join('\n'))
    return
  }

  if (!coloredPlot) {
    return
  }

  await setupRenderer()
  const { renderImage, renderTerminalPlot } = await import('./render')

  if (protocol === undefined) {
    if ('plots' in figure) {
      for (const plot of figure.plots) {
        console.log('\n' + renderTerminalPlot(plot, columns - 1).join('\n'))
      }
    }

    return
  }

  const png = renderImage(figure, 'terminal')
  const image = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const imageColumns = Math.min(columns - 1, 84)
  const aspect = image.getUint32(20) / image.getUint32(16)
  const imageRows = Math.min(stdout.rows - 8, Math.ceil((imageColumns * aspect) / 2))

  stdout.write('\n' + inlineImage(png, protocol, imageColumns, imageRows))
}

async function chooseScenario(demo: Demo): Promise<Demo['build'] | undefined> {
  if (demo.choices === undefined || env.NO_COLOR !== undefined) {
    return demo.build
  }

  intro(demo.title, { output: stderr })
  const selection = await select<Demo['build']>({
    message: 'Choose a scenario',
    options: [
      { value: demo.build, label: 'Default' },
      ...demo.choices.map(({ label, build }) => ({ value: build, label })),
    ],
    output: stderr,
  })

  return isCancel(selection) ? undefined : selection
}

function wrap(text: string, width: number): string {
  if (width === 0) {
    return text
  }

  const lines: string[] = []

  let line = ''

  for (const word of text.split(' ')) {
    if (line && Bun.stringWidth(line + ' ' + word) > width) {
      lines.push(line)
      line = word
    } else {
      line = line ? line + ' ' + word : word
    }
  }

  return [...lines, line].join('\n')
}

try {
  await run()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}

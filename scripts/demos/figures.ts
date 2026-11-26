import { mkdir } from 'node:fs/promises'
import { catalog, loadDemo } from './catalog'
import { setupRenderer } from './setup'

const names = Bun.argv.slice(2)
const entries = await catalog()

for (const name of names) {
  if (!entries.some(({ command }) => command === name)) {
    throw new Error(`Unknown demo ${name}. Run bun run demo --no-input to list demos.`)
  }
}

await setupRenderer()
const { renderImage } = await import('./render')

for (const entry of entries) {
  if (names.length > 0 && !names.includes(entry.command)) {
    continue
  }

  const demo = await loadDemo(entry)
  const { figures } = await demo.build()
  const directory = new URL('figures/', entry.directory)

  await mkdir(directory, { recursive: true })

  for (const figure of figures) {
    const target = new URL(`${figure.id}.png`, directory)

    await Bun.write(target, renderImage(figure))
    console.log(`${entry.command}  ${figure.id}.png`)
  }
}

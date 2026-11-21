import lock from './package-lock.json' with { type: 'json' }

const directory = import.meta.dir
const entry = Bun.file(`${directory}/node_modules/mpl/dist/browser/index.js`)
const installedLock = Bun.file(`${directory}/node_modules/.package-lock.json`)

export async function setupRenderer(): Promise<void> {
  if ((await entry.exists()) && (await installedLock.exists())) {
    const installed = await installedLock.json()
    if (installed.packages?.['node_modules/mpl']?.resolved === lock.packages['node_modules/mpl'].resolved) {
      return
    }
  }
  console.error('Setting up the pinned mpl renderer (requires Node.js 24+ and npm).')
  const install = Bun.spawn(['npm', 'ci', '--no-audit', '--no-fund'], { cwd: directory, stdout: 2, stderr: 'inherit' })
  if ((await install.exited) !== 0 || !(await entry.exists())) {
    throw new Error('Could not build mpl. Check Node.js and npm, then retry with bun run demo:setup.')
  }
}

if (import.meta.main) {
  await setupRenderer()
}

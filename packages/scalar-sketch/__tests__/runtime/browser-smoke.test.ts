import { expect, test } from 'bun:test'
import packageManifest from '../../../package.json' with { type: 'json' }

const COLD_BROWSER_START_TIMEOUT = 120_000

// Every JavaScript entrypoint of the published package: the main and `/wire`
// subpaths. The two JSON files in the export map are data, not modules.
const subpaths = Object.keys(packageManifest.exports)
  .filter((key) => !key.endsWith('.json'))
  .map((key) => `knotkit/${key.slice(2)}`)

function entryModule(): string {
  const loads = subpaths.map(
    (specifier) => `  report[${JSON.stringify(specifier)}] = await load(() => import(${JSON.stringify(specifier)}))`,
  )

  return `type Namespace = Record<string, unknown>
const report: Record<string, string[] | { error: string }> = {}

async function load(importer: () => Promise<Namespace>): Promise<string[] | { error: string }> {
  try {
    return Object.keys(await importer()).toSorted()
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

${loads.join('\n')}
console.info('knotkit-smoke-complete', JSON.stringify(report))
`
}

async function bundledPage(): Promise<string> {
  const result = await Bun.build({
    entrypoints: ['browser-smoke-entry.ts'],
    files: { 'browser-smoke-entry.ts': entryModule() },
    root: new URL('.', import.meta.url).pathname,
    target: 'browser',
    format: 'esm',
    conditions: Bun.env['KNOTKIT_WEBVIEW_BUILD'] === '1' ? [] : ['@knotkit/source'],
    minify: false,
  })
  const output = result.outputs.find((candidate) => candidate.kind === 'entry-point')

  if (!result.success || output === undefined) {
    throw new Error(`Bun did not bundle the browser smoke entrypoint: ${result.logs.join('\n')}`)
  }

  return output.text()
}

test(
  'every knotkit subpath loads in a browser and exposes its exports',
  async () => {
    const script = await bundledPage()

    let settle: ((value: string) => void) | undefined
    let fail: ((reason: Error) => void) | undefined
    const completed = new Promise<string>((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    const shell = `<script>
    window.addEventListener('error', (event) => console.info('knotkit-smoke-error', event.message))
    window.addEventListener('unhandledrejection', (event) => console.info('knotkit-smoke-error', String(event.reason)))
  </script>
  <script type="module" src="/smoke.js"></script>`
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        if (new URL(request.url).pathname === '/smoke.js') {
          return new Response(script, { headers: { 'content-type': 'text/javascript' } })
        }

        return new Response(shell, { headers: { 'content-type': 'text/html' } })
      },
    })
    const view = new Bun.WebView({
      width: 800,
      height: 600,
      console: (_type, ...args) => {
        if (args[0] === 'knotkit-smoke-complete' && typeof args[1] === 'string') {
          settle?.(args[1])
        }

        if (args[0] === 'knotkit-smoke-error' && typeof args[1] === 'string') {
          fail?.(new Error(`The browser smoke page failed: ${args[1]}`))
        }
      },
    })

    try {
      await view.navigate(server.url.toString())
      const report = JSON.parse(await completed) as Record<string, string[] | { error: string }>

      expect(Object.keys(report).toSorted()).toEqual(subpaths.toSorted())

      for (const specifier of subpaths) {
        const browserExports = report[specifier]
        const expected = Object.keys((await import(specifier)) as Record<string, unknown>).toSorted()

        expect(browserExports, `${specifier} failed to load in the browser`).toEqual(expected)
        expect(expected.length, `${specifier} exposes no exports`).toBeGreaterThan(0)
      }
    } finally {
      view.close()
      server.stop(true)
    }
  },
  COLD_BROWSER_START_TIMEOUT,
)

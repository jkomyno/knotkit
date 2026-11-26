import { $ } from 'bun'
import { measureProductionBundleBytes } from './bundle.ts'
import type { EvaluationRawRecord } from './protocol.ts'
import {
  EVALUATION_OUTPUT_RELATIVE,
  KNOTKIT_EVALUATION_REVISION,
  REPOSITORY_ROOT,
  machineEnvironment,
} from './revision.ts'

const page = Bun.fileURLToPath(new URL('./webview-page.ts', import.meta.url))
const rawRoot = `${REPOSITORY_ROOT}/${EVALUATION_OUTPUT_RELATIVE}/raw`
const bundleBytes = await measureProductionBundleBytes()
const repeat = Bun.argv.includes('--repeat')

const build = await Bun.build({
  entrypoints: [page],
  target: 'browser',
  format: 'esm',
  conditions: ['@knotkit/source'],
  minify: false,
  define: {
    EVALUATION_REPEAT: JSON.stringify(repeat),
    EVALUATION_MACHINE: JSON.stringify(machineEnvironment()),
    KNOTKIT_REVISION: JSON.stringify(KNOTKIT_EVALUATION_REVISION),
    KNOTKIT_BUNDLE_BYTES: JSON.stringify(bundleBytes.knotkit),
    BLOOM_FILTERS_BUNDLE_BYTES: JSON.stringify(bundleBytes['bloom-filters']),
  },
})
const output = build.outputs.find((candidate) => candidate.kind === 'entry-point')

if (output === undefined) {
  throw new Error('Bun did not produce the WebView evaluation entrypoint')
}

const script = await output.text()

let settle: ((value: string) => void) | undefined
const completed = new Promise<string>((resolve) => {
  settle = resolve
})
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url)

    if (pathname === '/evaluation.js') {
      return new Response(script, { headers: { 'content-type': 'text/javascript' } })
    }

    return new Response('<script type="module" src="/evaluation.js"></script>', {
      headers: { 'content-type': 'text/html' },
    })
  },
})

const view = new Bun.WebView({
  width: 800,
  height: 600,
  console: (_type, ...args) => {
    if (args[0] === 'knotkit-evaluation-complete' && typeof args[1] === 'string') {
      settle?.(args[1])
    }
  },
})

try {
  await view.navigate(server.url.toString())
  const value = JSON.parse(await completed) as { readonly repeat: boolean; readonly records: EvaluationRawRecord[] }

  await $`mkdir -p ${rawRoot}`
  await Bun.write(
    `${rawRoot}/${value.repeat ? 'repeat-webview.json' : 'webview.json'}`,
    JSON.stringify(value.records, null, 2) + '\n',
  )
} finally {
  view.close()
  server.stop(true)
}

import { expect, test } from 'bun:test'

const page = new URL('./webview-page.ts', import.meta.url).pathname

async function bundledPage(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [page],
    target: 'browser',
    format: 'esm',
    conditions: Bun.env['KNOTKIT_WEBVIEW_BUILD'] === '1' ? [] : ['@knotkit/source'],
    minify: false,
  })
  const output = result.outputs.find((candidate) => candidate.kind === 'entry-point')

  if (output === undefined) {
    throw new Error('Bun did not produce the WebView runtime entrypoint')
  }
  return output.text()
}

function deferred<T>(): {
  readonly completed: Promise<T>
  readonly resolve: (value: T) => void
  readonly reject: (reason: Error) => void
} {
  let settle: ((outcome: T) => void) | undefined
  let fail: ((reason: Error) => void) | undefined
  const completed = new Promise<T>((resolve, reject) => {
    settle = resolve
    fail = reject
  })
  return { completed, resolve: (value) => settle?.(value), reject: (reason) => fail?.(reason) }
}

// On Linux this test drives a real Chrome over the DevTools protocol, and a
// cold browser start on a shared CI runner has taken over 50s, far past the 5s
// default. A page that reports an explicit runtime error rejects the deferred
// immediately instead of waiting out the budget.
test('Bun.WebView preserves reviewed scalar-sketch vectors', async () => {
  const script = await bundledPage()
  const completion = deferred<string>()
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === '/runtime.js') {
        return new Response(script, { headers: { 'content-type': 'text/javascript' } })
      }
      return new Response(shell, { headers: { 'content-type': 'text/html' } })
    },
  })

  const view = new Bun.WebView({
    width: 800,
    height: 600,
    console: (_type, ...args) => {
      if (args[0] === 'knotkit-runtime-complete' && typeof args[1] === 'string') {
        completion.resolve(args[1])
      }
      if (args[0] === 'knotkit-runtime-error' && typeof args[1] === 'string') {
        completion.reject(new Error(`The scalar-sketch WebView runtime failed: ${args[1]}`))
      }
    },
  })
  // The shell registers the error channel before the runtime module loads, so an
  // evaluation-time failure (a broken bundle, a throwing import) still reports
  // instead of leaving the deferred to wait out the whole budget.
  const shell = `<script>
    window.addEventListener('error', (event) => console.info('knotkit-runtime-error', event.message))
    window.addEventListener('unhandledrejection', (event) => console.info('knotkit-runtime-error', String(event.reason)))
  </script>
  <script type="module" src="/runtime.js"></script>`
  try {
    await view.navigate(server.url.toString())
    expect(await completion.completed).toBe('[]')
  } finally {
    view.close()
    server.stop(true)
  }
}, 120_000)

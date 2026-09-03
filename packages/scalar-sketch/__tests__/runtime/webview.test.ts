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

  if (output === undefined) throw new Error('Bun did not produce the WebView runtime entrypoint')
  return output.text()
}

function oneShot<T>(): { readonly completed: Promise<T>; readonly resolve: (value: T) => void } {
  let settle: ((value: T) => void) | undefined
  const completed = new Promise<T>((resolve) => {
    settle = resolve
  })
  return { completed, resolve: (value) => settle?.(value) }
}

// On Linux this test drives a real Chrome over the DevTools protocol, and a
// cold browser start on a shared CI runner has taken over 50s, far past the 5s
// default.
test('Bun.WebView preserves reviewed scalar-sketch vectors', async () => {
  const script = await bundledPage()
  const completion = oneShot<string>()
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === '/runtime.js') return new Response(script, { headers: { 'content-type': 'text/javascript' } })
      return new Response('<script type="module" src="/runtime.js"></script>', {
        headers: { 'content-type': 'text/html' },
      })
    },
  })

  const view = new Bun.WebView({
    width: 800,
    height: 600,
    console: (_type, ...args) => {
      if (args[0] === 'knotkit-runtime-complete' && typeof args[1] === 'string') completion.resolve(args[1])
    },
  })
  try {
    await view.navigate(server.url.toString())
    expect(await completion.completed).toBe('[]')
  } finally {
    view.close()
    server.stop(true)
  }
}, 120_000)

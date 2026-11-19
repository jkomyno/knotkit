import { fileURLToPath } from 'node:url'
import { expect, test } from 'bun:test'
import { runtimeRecord } from '../support/cases'

const backend = process.platform === 'darwin' ? 'webkit' : 'chrome'
const timeout = 120_000

test(
  'Bun.WebView agrees with Bun on corpus bytes and integer results',
  async () => {
    const expected = runtimeRecord()
    const bundle = await Bun.build({
      entrypoints: [fileURLToPath(new URL('./webview-page.ts', import.meta.url))],
      target: 'browser',
      format: 'iife',
      conditions: ['@knotkit/source'],
      throw: true,
    })
    const script = await bundle.outputs[0].text()
    const server = Bun.serve({
      port: 0,
      routes: {
        '/': new Response('<!doctype html><body><script src="/runtime.js"></script></body>', {
          headers: { 'Content-Type': 'text/html' },
        }),
        '/runtime.js': new Response(script, { headers: { 'Content-Type': 'text/javascript' } }),
      },
    })
    const view = new Bun.WebView({ backend })
    try {
      await view.navigate(server.url.href)
      expect(await view.evaluate('document.body.dataset.record')).toBe(JSON.stringify(expected))
    } finally {
      view.close()
      server.stop(true)
    }
  },
  timeout,
)

test(
  'the local demo re-bands, shows groups, and reports invalid banding',
  async () => {
    const view = new Bun.WebView({ backend })
    try {
      await view.navigate(new URL('../../build/demo/index.html', import.meta.url).href)
      const initial = await view.evaluate(`new Promise((resolve, reject) => {
      const candidates = document.querySelector('#candidate-count')
      const deadline = performance.now() + 15_000
      const poll = () => {
        if (candidates.textContent === '77') {
          resolve(document.querySelector('#group-select').options.length)
        } else if (performance.now() > deadline) {
          reject(new Error('The demo did not score the pinned 77 candidates'))
        } else {
          setTimeout(poll, 25)
        }
      }
      poll()
    })`)
      expect(initial).toBe(62)

      const changed = await view.evaluate(`(() => {
      const bands = document.querySelector('#band-count')
      bands.value = '1'
      bands.dispatchEvent(new Event('input'))
      return Number(document.querySelector('#candidate-count').textContent)
    })()`)
      expect(changed).toBeGreaterThan(0)
      expect(changed).toBeLessThan(77)

      const error = await view.evaluate(`(() => {
      const bands = document.querySelector('#band-count')
      bands.max = '128'
      bands.value = '128'
      bands.dispatchEvent(new Event('input'))
      const panel = document.querySelector('#demo-error')
      return panel.hidden ? '' : panel.textContent
    })()`)
      expect(error).toContain('BANDING_EXCEEDS_SIGNATURE')
    } finally {
      view.close()
    }
  },
  timeout,
)

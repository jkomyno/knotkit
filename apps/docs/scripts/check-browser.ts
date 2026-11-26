import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium, type Page } from 'playwright'

const dist = path.resolve(import.meta.dir, '../dist')
assert.ok(await Bun.file(path.join(dist, 'index.html')).exists(), 'Run bun run build before checking the site')

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    const file = Bun.file(path.join(dist, pathname, pathname.endsWith('/') ? 'index.html' : ''))

    return (await file.exists()) ? new Response(file) : new Response('Missing', { status: 404 })
  },
})

interface RenderJob {
  readonly id: number
  readonly values: { readonly seed: number }
}

declare global {
  interface Window {
    readonly renderProbe: {
      readonly jobs: readonly RenderJob[]
      readonly reply: (id: number, summary: string) => void
    }
    readonly registeredTools: Map<string, (input: { path: string }) => Promise<unknown>>
  }
}

async function checkRenderQueue(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const jobs: RenderJob[] = []

    let reply: (id: number, summary: string) => void
    class ControlledWorker extends EventTarget {
      constructor() {
        super()
        reply = (id, summary) => {
          this.dispatchEvent(
            new MessageEvent('message', { data: { id, rendered: { summary: [summary], figures: [] } } }),
          )
        }
      }

      postMessage(job: RenderJob): void {
        jobs.push(job)
      }

      terminate(): void {}
    }

    Object.defineProperty(window, 'Worker', { value: ControlledWorker })
    Object.defineProperty(window, 'renderProbe', {
      value: {
        jobs,
        reply: (id: number, summary: string) => reply(id, summary),
      },
    })
  })

  await page.goto(new URL('/modules/scalar-sketch/', server.url).href)
  const summary = page.locator('[data-demo-summary]')
  const original = await summary.textContent()
  const seed = page.locator('input[name="seed"]')

  for (const value of [8, 9, 10]) {
    await seed.evaluate((input: HTMLInputElement, next) => {
      input.value = String(next)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, value)
    await page.waitForFunction(
      (expected) => document.querySelector('[data-output="seed"]')?.textContent === String(expected),
      value,
    )
  }

  const initial = await page.evaluate(() => window.renderProbe.jobs)

  assert.deepEqual(
    initial.map(({ values }) => values.seed),
    [8],
    'Only the first render may start while it is in flight',
  )
  assert.ok(initial[0])
  await page.evaluate((id) => window.renderProbe.reply(id, 'obsolete render'), initial[0].id)
  const queued = await page.evaluate(() => window.renderProbe.jobs)

  assert.deepEqual(
    queued.map(({ values }) => values.seed),
    [8, 10],
    'Completion must dispatch only the latest pending form',
  )
  assert.equal(await summary.textContent(), original, 'An obsolete response must not replace the visible result')
  assert.ok(queued[1])
  await page.evaluate((id) => window.renderProbe.reply(id, 'latest render'), queued[1].id)
  assert.equal((await summary.textContent())?.trim(), 'latest render')
}

async function checkProblemTooltip(page: Page): Promise<void> {
  await page.goto(new URL('/problems/word-ladder/', server.url).href)
  const chart = page.locator('.kx-mpl__canvas--wide').getByRole('application').first()

  await chart.press('ArrowRight')
  const tooltip = page.locator('.mpl-tip').filter({ visible: true }).first()

  await tooltip.waitFor()
  assert.match((await tooltip.innerText()).trim(), /\d/, 'The keyboard tooltip must show a plotted value')
}

async function checkAgentRoutes(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const tools = new Map<string, (input: { path: string }) => Promise<unknown>>()

    Object.defineProperty(window, 'registeredTools', { value: tools })
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool: (tool: { name: string; execute: (input: { path: string }) => Promise<unknown> }) =>
          tools.set(tool.name, tool.execute),
      },
    })
  })
  const requests: URL[] = []

  page.on('request', (request) => requests.push(new URL(request.url())))
  await page.route('https://offsite.invalid/**', (route) => route.abort())
  await page.goto(new URL('/guides/reprioritize/', server.url).href)
  await page.waitForFunction(() => window.registeredTools.has('knotkit_read_page'))

  const read = (pathname: string) =>
    page.evaluate(
      (requestedPath) => window.registeredTools.get('knotkit_read_page')?.({ path: requestedPath }),
      pathname,
    )
  const home = await Bun.file(path.join(dist, 'index.md')).text()
  const heap = await Bun.file(path.join(dist, 'modules/heap.md')).text()

  assert.deepEqual(await read('/'), { markdown: home })
  assert.deepEqual(await read('/modules/heap/'), { markdown: heap })
  assert.deepEqual(await read('/modules/heap.md'), { markdown: heap })
  assert.deepEqual(await read('https://offsite.invalid/'), { error: 'Pass a site path that starts with a single /.' })
  assert.deepEqual(await read('/\\offsite.invalid/'), { error: 'Pass a path on this site.' })
  assert.deepEqual(await read('/.//offsite.invalid/'), { error: 'No page at /.//offsite.invalid/' })
  assert.ok(
    requests.every((request) => request.origin === server.url.origin),
    'The page reader made an off-site request',
  )
}

async function checkGuideDownloads(page: Page): Promise<void> {
  const allRequested = Promise.withResolvers<void>()
  const requested = new Set<string>()

  await page.route(/\/run\/(?:guides\/merge-sorted|knotkit\/(?:heap|sorted-merge))\.js$/, async (route) => {
    requested.add(new URL(route.request().url()).pathname)

    if (requested.size === 3) {
      allRequested.resolve()
    }

    await allRequested.promise
    await route.continue()
  })

  try {
    await page.goto(new URL('/guides/merge-sorted/', server.url).href)
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    await page
      .locator('[data-run-output]')
      .filter({ hasText: /pass ·/ })
      .waitFor()
    assert.equal(requested.size, 3, 'All guide downloads must start before any of them finishes')
  } finally {
    allRequested.resolve()
  }
}

async function checkModuleExample(page: Page): Promise<void> {
  await page.goto(new URL('/modules/cache/', server.url).href)
  const runner = page.locator('[data-run="modules/cache"]')
  const displayed = await runner.locator('[data-run-pane]').innerText()

  assert.ok(displayed.includes('sieveCache'), 'The runner must display the selected cache example')
  await runner.getByRole('button', { name: 'Run', exact: true }).click()
  await runner.locator('[data-run-status][data-state="pass"]').waitFor()
  assert.match(await runner.locator('[data-run-output]').innerText(), /cache\.peek\('b'\)/)
}

async function checkBenchmarkLinks(page: Page): Promise<void> {
  await page.goto(server.url.href)
  const links = await page
    .locator('.kx-results a')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
  const titles = [
    'Intersection cardinality',
    'Read a short sorted prefix',
    'Build and update every key',
    'Construct singleton sets',
  ]

  assert.equal(links.length, titles.length)

  for (const [index, title] of titles.entries()) {
    const link = links[index]

    assert.ok(link)
    const url = new URL(link, server.url)

    await page.goto(server.url.href)
    await page.goto(url.href)
    await page.waitForFunction((id) => {
      const selector = document.querySelector<HTMLSelectElement>('[data-benchmark-comparison]')

      return selector?.value === id
    }, url.hash.slice(1))
    const workload = await page.locator('[data-benchmark-workload] option:checked').textContent()

    assert.equal(workload?.split(' · ')[0], title, `${link} must select the workload cited on the homepage`)
  }
}

try {
  const browser = await chromium.launch()

  try {
    for (const check of [
      checkRenderQueue,
      checkProblemTooltip,
      checkAgentRoutes,
      checkGuideDownloads,
      checkModuleExample,
      checkBenchmarkLinks,
    ]) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })

      page.setDefaultTimeout(8_000)

      try {
        await check(page)
        console.log(`${check.name} passed`)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  server.stop(true)
}

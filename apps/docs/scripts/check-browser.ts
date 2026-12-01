import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium, type Page } from 'playwright'
import { benchmarks } from '../src/lib/catalog'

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

  await runner.getByRole('button', { name: 'Edit', exact: true }).click()
  await runner.getByRole('textbox').fill("const value: number = 42\nconsole.log('edited value', value)")
  await runner.getByRole('button', { name: 'Run', exact: true }).click()
  await runner.locator('[data-run-output]').filter({ hasText: 'edited value 42' }).waitFor()
}

async function checkModuleExampleMarkup(page: Page): Promise<void> {
  await page.goto(new URL('/modules/cache/', server.url).href)
  const example = page.locator('[data-run="modules/cache"] [data-run-pane] .kx-run__variant > .expressive-code').first()

  assert.ok(await example.isVisible(), 'The code must render inside the runner without JavaScript')
  assert.match(await example.innerText(), /sieveCache/)
}

async function checkHybridDocsDemo(page: Page): Promise<void> {
  await page.goto(new URL('/guides/hybrid-docs-search/', server.url).href)
  const demo = page.locator('[data-hybrid-docs]')
  const query = demo.getByRole('searchbox', { name: /Search Knotkit/ })
  const keyword = demo.locator('[data-search-method="keyword"]')
  const semantic = demo.locator('[data-search-method="semantic"]')
  const hybrid = demo.locator('[data-search-method="hybrid"]')

  assert.equal(await keyword.getByRole('link').first().getAttribute('href'), '/modules/graph/')
  await demo.getByRole('button', { name: 'Customer quotas' }).click()
  await keyword.getByText('No keyword matches.').waitFor()
  assert.equal(await keyword.getByRole('link').count(), 0)
  assert.equal(await semantic.getByRole('link').first().getAttribute('href'), '/modules/rate-limit/')
  assert.equal(await hybrid.getByRole('link').first().getAttribute('href'), '/modules/rate-limit/')

  await demo.getByRole('button', { name: 'Sample a stream' }).click()
  assert.equal(await keyword.getByRole('link').first().getAttribute('href'), '/modules/sampling/')
  assert.equal(await hybrid.getByRole('link').first().getAttribute('href'), '/modules/sampling/')

  await page.context().route('https://huggingface.co/**', (route) => route.abort())
  await query.fill('leastRecentlyUsedCache')
  await query.press('Enter')
  assert.equal(await keyword.getByRole('link').first().getAttribute('href'), '/modules/cache/')
  await demo.getByRole('status').filter({ hasText: 'Semantic search is unavailable.' }).waitFor()
  assert.equal(await hybrid.getByRole('link').count(), 0)

  await demo.getByRole('button', { name: 'Customer quotas' }).click()
  assert.equal(await hybrid.getByRole('link').first().getAttribute('href'), '/modules/rate-limit/')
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

  await page.goto(new URL('/benchmarks/', server.url).href)
  const workloads = benchmarks.comparisons.flatMap((comparison) => comparison.workloads)
  const tables = page.getByRole('table')

  assert.equal(await tables.count(), workloads.length, 'Every workload must be visible without JavaScript')
  assert.equal(
    await tables.locator('tbody tr').count(),
    workloads.reduce((sum, workload) => sum + workload.rows.length, 0),
  )

  const comparisons = page.getByRole('navigation', { name: 'Benchmark comparisons' })

  await comparisons.getByRole('link', { name: 'Heap', exact: true }).click()
  assert.equal(await page.locator(':target').innerText(), 'Heap')

  for (const [index, title] of titles.entries()) {
    const link = links[index]

    assert.ok(link)
    const url = new URL(link, server.url)

    await page.goto(url.href)

    assert.equal(
      await page.locator(':target').innerText(),
      title,
      `${link} must target the workload cited on the homepage`,
    )
    await page.getByRole('table', { name: title, exact: true }).waitFor()
  }
}

async function checkLandingFirstUse(page: Page): Promise<void> {
  await page.goto(server.url.href)
  const preview = page.getByRole('figure', { name: 'Read a key range from bytes' })
  const output = preview.getByRole('status')

  assert.equal(await output.innerText(), '23, 31')
  await preview.getByRole('radio', { name: '20–39' }).press('ArrowRight')
  assert.equal(await output.innerText(), '42, 56')
  assert.deepEqual(await preview.locator('[data-matched]').allTextContents(), ['42', '56'])

  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const headline = page.getByRole('heading', { level: 1 })
  const position = await headline.boundingBox()
  const disclosure = preview.getByText('View the TypeScript', { exact: true })
  const code = preview.getByRole('region', { name: 'TypeScript source' })

  assert.ok(position)
  await disclosure.press('Enter')
  await code.waitFor()
  assert.equal((await headline.boundingBox())?.y, position.y, 'Opening the source must keep the headline in place')
  assert.ok(await code.evaluate((pane) => pane.scrollHeight > pane.clientHeight), 'The source scrolls within the demo')
  const source = code.locator('.expressive-code > .frame > pre').first()

  assert.ok(await source.evaluate((pane) => pane.scrollWidth <= pane.clientWidth), 'Long source lines wrap in the demo')
  await disclosure.press('Enter')
  await code.waitFor({ state: 'hidden' })

  await page.getByRole('link', { name: 'Run the TypeScript example' }).click()
  const runner = page.locator('[data-run="sorted-shards"]')
  const result = runner.locator('[data-run-output]')

  await runner.getByRole('button', { name: 'Run', exact: true }).click()
  await runner.locator('[data-run-status][data-state="pass"]').waitFor()
  assert.match(await result.innerText(), /readIds\(20, 40\).+\[23, 31\]/)
  const bounds = await result.boundingBox()
  const viewport = page.viewportSize()

  assert.ok(
    bounds && viewport && bounds.y + bounds.height <= viewport.height,
    'Run results are visible without scrolling',
  )

  await runner.getByRole('tab', { name: 'Thousands of items' }).click()
  await runner.getByRole('button', { name: 'Run', exact: true }).click()
  await runner.locator('[data-run-status][data-state="pass"]').waitFor()
  assert.match(await result.innerText(), /packed\.byteLength < fullKeys\.byteLength/)
}

async function checkLegacyBenchmarkLink(page: Page): Promise<void> {
  await page.goto(new URL('/benchmarks/?workload=2#bitset', server.url).href)
  await page.waitForURL((url) => url.hash === '#bitset-workload-2')
  assert.equal(await page.locator(':target').innerText(), 'Intersection cardinality')
}

async function checkAgentPlacement(page: Page): Promise<void> {
  await page.goto(new URL('/choosing/', server.url).href)
  const content = page.locator('.sl-markdown-content')

  assert.match(await content.locator(':scope > :first-child').innerText(), /^For coding agents/)

  for (const task of await content.locator('.kx-router__need').allTextContents()) {
    assert.match(task, /^\p{Lu}/u)
  }

  for (const [pathname, heading] of [
    ['/getting-started/', 'Set up your coding agent'],
    ['/modules/cache/', 'Prompt an agent'],
    ['/modules/heap/', 'Prompt an agent'],
    ['/modules/sorted-merge/', 'Prompt an agent'],
  ]) {
    await page.goto(new URL(pathname, server.url).href)
    assert.equal(await content.getByRole('heading', { level: 2 }).first().innerText(), heading)
    await content.getByRole('button', { name: 'Copy prompt' }).waitFor()
  }
}

async function checkTaskFilter(page: Page): Promise<void> {
  await page.goto(new URL('/choosing/', server.url).href)
  const filter = page.getByRole('searchbox', { name: 'Filter tasks' })
  const rows = page.locator('[data-filter-item]:visible')
  const empty = page.getByText('Nothing matches.', { exact: false })
  const total = await rows.count()

  await filter.fill('top k')
  assert.deepEqual(await rows.getByRole('link').allTextContents(), ['heap'])
  assert.equal(await empty.isVisible(), false)

  await filter.fill('no-such-knotkit-task')
  assert.equal(await rows.count(), 0)
  await empty.waitFor()

  await filter.clear()
  assert.equal(await rows.count(), total)
  assert.equal(await empty.isVisible(), false)
}

async function checkDocsSearch(page: Page): Promise<void> {
  await page.goto(new URL('/modules/heap/', server.url).href)
  await page.getByRole('button', { name: /Search \(/ }).click()
  const dialog = page.getByRole('dialog')

  await dialog.getByRole('combobox').fill('denseIntegerMinPriorityQueue')
  const result = dialog.getByRole('option').first().locator('a')
  const pathname = '/reference/knotkit/heap/functions/denseintegerminpriorityqueue/'

  assert.equal(await result.getAttribute('href'), pathname)
  await result.click()
  await page.waitForURL(new URL(pathname, server.url).href)
}

async function checkSearchPosition(page: Page): Promise<void> {
  const icon = page.locator('.zbs-search-button__icon svg')

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(new URL('/getting-started/', server.url).href)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const position = await icon.boundingBox()

    assert.ok(position, 'The search icon must be visible')

    if (width === 1440) {
      await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Guides' }).click()
      await page.waitForURL(new URL('/guides/', server.url).href)
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      assert.deepEqual(await icon.boundingBox(), position, 'Changing sections must keep the search icon in place')
    }

    await page.locator('a.site-title').click()
    await page.waitForURL(server.url.href)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    assert.deepEqual(await icon.boundingBox(), position, 'The landing page must keep the search icon in place')
  }
}

async function checkEffectRateLimitDemo(page: Page): Promise<void> {
  await page.goto(new URL('/guides/effect-rate-limit/', server.url).href)
  const demo = page.locator('[data-effect-rate-limit]')
  const client = demo.getByRole('textbox', { name: 'Client ID' })
  const result = demo.getByRole('status')
  const responses = demo.locator('tbody tr td:nth-child(3)')

  await demo.getByRole('button', { name: 'Send 5 requests' }).click()
  await result.filter({ hasText: '5 responses. Last status 429.' }).waitFor()
  assert.deepEqual(await responses.allTextContents(), ['200', '200', '200', '429', '429'])
  assert.equal(await demo.locator('tbody tr').last().locator('td').last().textContent(), '5 s')

  await client.fill('another-client')
  await client.press('Enter')
  await demo.locator('tbody tr').nth(5).waitFor()
  assert.equal(await responses.last().textContent(), '200')

  await client.fill('client-a')
  await demo.getByRole('button', { name: 'Advance 5 seconds' }).click()
  await demo.getByRole('button', { name: 'Send request' }).click()
  await demo.locator('tbody tr').nth(6).waitFor()
  assert.equal(await responses.last().textContent(), '200')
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
      checkModuleExampleMarkup,
      checkHybridDocsDemo,
      checkSearchPosition,
      checkDocsSearch,
      checkEffectRateLimitDemo,
      checkLandingFirstUse,
      checkBenchmarkLinks,
      checkLegacyBenchmarkLink,
      checkAgentPlacement,
      checkTaskFilter,
    ]) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
        javaScriptEnabled: check !== checkBenchmarkLinks && check !== checkModuleExampleMarkup,
      })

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

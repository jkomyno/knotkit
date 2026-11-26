import { markdownPath } from '../lib/markdown-path'

/**
 * Read-only tools for an agent running in this browser tab, through WebMCP
 * (document.modelContext). A browser without the API never loads more than this
 * feature check. Tool results contain page text, so they are marked untrusted.
 */
interface Tool {
  readonly name: string
  readonly description: string
  readonly inputSchema: object
  readonly annotations: object
  readonly execute: (input: unknown) => Promise<unknown>
}

interface ModelContext {
  readonly registerTool: (tool: Tool, options: { signal: AbortSignal }) => void | Promise<void>
}

interface ModuleEntry {
  readonly module: string
  readonly oneLiner: string
  readonly solves: readonly string[]
  readonly page: string
  readonly markdown: string
}

const readOnly = { readOnlyHint: true, untrustedContentHint: true }
let modules: Promise<readonly ModuleEntry[]> | undefined

function loadModules(): Promise<readonly ModuleEntry[]> {
  modules ??= fetch('/data/modules.json').then((response) => response.json() as Promise<readonly ModuleEntry[]>)
  return modules
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2)
}

function field(input: unknown, name: string): unknown {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>)[name] : undefined
}

const tools: readonly Tool[] = [
  {
    name: 'knotkit_find_module',
    description:
      'Find the Knotkit modules whose stated tasks best match a task description. Returns module names, the matching task lines, and the Markdown page to read next.',
    inputSchema: {
      type: 'object',
      properties: { task: { type: 'string', description: 'What you are trying to do, in plain words.' } },
      required: ['task'],
      additionalProperties: false,
    },
    annotations: readOnly,
    execute: async (input) => {
      const query = words(String(field(input, 'task') ?? ''))
      const ranked = (await loadModules())
        .map((entry) => {
          const lines = [entry.oneLiner, ...entry.solves]
          const scored = lines.map((line) => ({
            line,
            score: query.filter((word) => line.toLowerCase().includes(word)).length,
          }))
          const best = scored.toSorted((left, right) => right.score - left.score).slice(0, 2)

          return {
            module: entry.module,
            score: best[0]?.score ?? 0,
            matches: best.map(({ line }) => line),
            markdown: entry.markdown,
          }
        })
        .filter(({ score }) => score > 0)
        .toSorted((left, right) => right.score - left.score)
        .slice(0, 5)

      return { modules: ranked }
    },
  },
  {
    name: 'knotkit_read_page',
    description:
      'Read any page of these docs as Markdown, by path, for example /modules/heap/ or /guides/top-k/. Use it after knotkit_find_module.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'A site path starting with /.' } },
      required: ['path'],
      additionalProperties: false,
    },
    annotations: readOnly,
    execute: async (input) => {
      const path = field(input, 'path')

      if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) {
        return { error: 'Pass a site path that starts with a single /.' }
      }

      const url = URL.parse(path, location.origin)

      if (url === null || url.origin !== location.origin) {
        return { error: 'Pass a path on this site.' }
      }

      url.pathname = markdownPath(url.pathname)
      url.search = ''
      url.hash = ''
      const response = await fetch(url, { redirect: 'error' })

      return response.ok ? { markdown: await response.text() } : { error: `No page at ${path}` }
    },
  },
]

export function registerAgentTools(): void {
  const context = (document as Document & { modelContext?: ModelContext }).modelContext

  if (context?.registerTool === undefined) {
    return
  }

  const lifetime = new AbortController()

  addEventListener('pagehide', () => lifetime.abort(), { once: true })

  for (const tool of tools) {
    void Promise.resolve(context.registerTool(tool, { signal: lifetime.signal })).catch(() => {})
  }
}

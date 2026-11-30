import { experimental_AstroContainer } from 'astro/container'
import mdxServer from '@astrojs/mdx/server.js'
import { getCollection, render, type CollectionEntry } from 'astro:content'
import type { APIRoute, GetStaticPaths } from 'astro'
import rehypeParse from 'rehype-parse'
import rehypeRemark from 'rehype-remark'
import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import { unified } from 'unified'
import { twoslashPopupClass } from '../lib/code-markup'

/**
 * Serves each docs page as Markdown at `<page>.md`.
 *
 * The page is rendered to HTML with the real components, then converted back
 * with remark, the same pipeline `starlight-llms-txt` uses for `llms-full.txt`.
 * Rendering first is what makes a matrix of capability-record tables, a
 * complexity badge, or a copy-prompt block arrive as content rather than as an
 * MDX tag an agent has to interpret.
 */
const astroContainer = await experimental_AstroContainer.create({
  renderers: [{ name: 'astro:jsx', ssr: mdxServer }],
})

interface HastNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

function classList(node: HastNode): string[] {
  const value = node.properties?.['className']

  return Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.split(/\s+/) : []
}

function textOf(node: HastNode): string {
  if (node.type === 'text') {
    return node.value ?? ''
  }

  return (node.children ?? []).map(textOf).join('')
}

function findNodes(node: HastNode, predicate: (candidate: HastNode) => boolean): HastNode[] {
  const found: HastNode[] = []

  for (const child of node.children ?? []) {
    if (predicate(child)) {
      found.push(child)
    }

    found.push(...findNodes(child, predicate))
  }

  return found
}

function codeBlock(node: HastNode): HastNode {
  const pre = findNodes(node, (candidate) => candidate.tagName === 'pre')[0]
  const language = typeof pre?.properties?.['dataLanguage'] === 'string' ? pre.properties['dataLanguage'] : undefined
  const lines = findNodes(node, (candidate) => classList(candidate).includes('ec-line'))
  const text =
    lines.length > 0
      ? lines.map((line) => textOf(line).replace(/\n$/, '')).join('\n')
      : textOf(pre ?? node).replace(/\n$/, '')

  return {
    type: 'element',
    tagName: 'pre',
    properties: {},
    children: [
      {
        type: 'element',
        tagName: 'code',
        properties: language === undefined ? {} : { className: [`language-${language}`] },
        children: [{ type: 'text', value: text }],
      },
    ],
  }
}

/**
 * A guide's runner becomes its labelled snippets: the tab bar, the buttons, and
 * the hidden editor and output drawer are page machinery, not content. A
 * module page's runner contributes no variants, so its example stays the
 * fence above it.
 */
function runnerBlocks(node: HastNode): HastNode[] {
  const variants = findNodes(node, (candidate) => classList(candidate).includes('kx-run__variant'))
  const bar = findNodes(node, (candidate) => classList(candidate).includes('kx-run__bar'))[0]
  const labels =
    bar === undefined
      ? []
      : findNodes(bar, (candidate) => candidate.tagName === 'button').map((button) => textOf(button).trim())

  return variants.flatMap((variant, index) => {
    // Normalize first: the twoslash popups and per-line wrappers have to go before the text is read.
    normalizeStarlightHtml(variant)
    const blocks = variant.children ?? []
    const label = labels[index]

    return label === undefined || label === '' ? blocks : [paragraph(label), ...blocks]
  })
}

function paragraph(text: string): HastNode {
  return {
    type: 'element',
    tagName: 'p',
    properties: {},
    children: [{ type: 'element', tagName: 'strong', properties: {}, children: [{ type: 'text', value: text }] }],
  }
}

/**
 * Starlight decorates rendered HTML in ways that matter on a page and get in the
 * way in Markdown: heading anchor links, and Expressive Code's per-line `<div>`s
 * which would otherwise become blank lines inside every code sample.
 */
function normalizeStarlightHtml(node: HastNode): void {
  if (!Array.isArray(node.children)) {
    return
  }

  node.children = node.children.flatMap((child) => {
    const classes = classList(child)

    if (child.type === 'comment' || classes.includes(twoslashPopupClass)) {
      return []
    }

    if (classes.includes('kx-run')) {
      return runnerBlocks(child)
    }

    if (child.tagName === 'a' && classes.includes('sl-anchor-link')) {
      return []
    }

    normalizeStarlightHtml(child)
    return [child.tagName === 'figure' && classes.includes('frame') ? codeBlock(child) : child]
  })
}

const htmlToMarkdown = unified()
  .use(rehypeParse, { fragment: true })
  .use(function normalizeStarlight() {
    return (tree) => {
      normalizeStarlightHtml(tree as HastNode)
    }
  })
  .use(rehypeRemark)
  .use(remarkGfm)
  .use(remarkStringify)

type Entry = CollectionEntry<'docs'>

export const getStaticPaths = (async () => {
  const entries = await getCollection('docs', (entry) => entry.data.draft !== true)

  return entries.map((entry) => ({
    // `content/docs/index.mdx` is served at `/index.md`, matching the page URL.
    params: { slug: entry.id },
    props: { entry },
  }))
}) satisfies GetStaticPaths

export const GET: APIRoute = async ({ props, request }) => {
  const { entry } = props as { entry: Entry }

  // TypeDoc already emits plain Markdown with final site links.
  let markdown = entry.body?.trim()

  if (!entry.id.startsWith('reference/') || markdown === undefined) {
    const { Content } = await render(entry)
    const html = await astroContainer.renderToString(Content, { request })

    markdown = String(await htmlToMarkdown.process(html)).trim()
  }

  const title = entry.data.hero?.title ?? entry.data.title
  const description = entry.data.hero?.tagline ?? entry.data.description
  const header = description === undefined ? `# ${title}` : `# ${title}\n\n> ${description}`

  return new Response(`${header}\n\n${markdown}\n`, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { mdxJsxFromMarkdown } from 'mdast-util-mdx-jsx'
import { mdxJsx } from 'micromark-extension-mdx-jsx'

const mdxOptions = {
  extensions: [{ disable: { null: ['htmlFlow', 'htmlText'] } }, mdxJsx()],
  mdastExtensions: [mdxJsxFromMarkdown()],
}

function gitPaths(root, options) {
  return execFileSync('git', ['ls-files', '-z', ...options], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
}

function* destinations(node) {
  if (node.type === 'link' || node.type === 'image' || node.type === 'definition') {
    yield { url: node.url, line: node.position.start.line }
  } else if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
    for (const attr of node.attributes) {
      if ((attr.name === 'href' || attr.name === 'src') && typeof attr.value === 'string') {
        yield { url: attr.value, line: attr.position.start.line }
      }
    }
  } else if (node.type === 'html') {
    for (const tag of node.value.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(?:a|img|source|video|audio)\b[^>]*>/gi)) {
      for (const attribute of tag[0].matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'=`]+))/gi)) {
        yield { url: attribute[1] ?? attribute[2] ?? attribute[3], line: node.position.start.line }
      }
    }
  }

  for (const child of node.children ?? []) {
    yield* destinations(child)
  }
}

export function brokenRelativeLinks(root) {
  const tracked = new Set(gitPaths(root, ['--cached']))
  const directories = new Set(['.'])

  for (const file of tracked) {
    for (let dir = path.posix.dirname(file); !directories.has(dir); dir = path.posix.dirname(dir)) {
      directories.add(dir)
    }
  }

  const failures = []

  function inRepository(target) {
    const name = path.relative(root, target).split(path.sep).join('/') || '.'

    return tracked.has(name) || directories.has(name)
  }

  const docs = gitPaths(root, ['--cached', '--others', '--exclude-standard', '--', '*.md', '*.mdx'])

  for (const doc of docs) {
    const file = path.join(root, doc)

    if (!existsSync(file)) {
      continue
    }

    const source = realpathSync(file)
    const relative = path.relative(root, source)

    if (relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      failures.push(`${doc}: document resolves outside the repository`)
      continue
    }

    const tree = fromMarkdown(readFileSync(file, 'utf8'), doc.endsWith('.mdx') ? mdxOptions : undefined)

    for (const { url, line } of destinations(tree)) {
      const pathname = url.split(/[?#]/, 1)[0]

      if (!pathname || pathname.startsWith('//') || /^[a-z][\w+.-]*:/i.test(pathname)) {
        continue
      }

      // Site-root links resolve against Astro's routes and are checked after the docs build.
      if (
        pathname.startsWith('/') &&
        (doc.startsWith('apps/docs/src/content/docs/') || doc === 'apps/docs/reference-readme.md')
      ) {
        continue
      }

      let valid = false

      try {
        const target = pathname.startsWith('/')
          ? path.resolve(root, decodeURIComponent(pathname.slice(1)))
          : path.resolve(path.dirname(file), decodeURIComponent(pathname))

        valid = inRepository(target) && inRepository(realpathSync(target))

        if (valid && pathname.endsWith('/')) {
          valid = statSync(target).isDirectory()
        }
      } catch (error) {
        if (
          !(error instanceof URIError) &&
          error.code !== 'ENOENT' &&
          error.code !== 'ENOTDIR' &&
          error.code !== 'ELOOP'
        ) {
          throw error
        }
      }

      if (!valid) {
        failures.push(`${doc}:${line}: ${url}`)
      }
    }
  }

  return failures
}

// Oxlint does not visit Markdown. Run once on this plugin's source when linting the repository.
export default {
  meta: { name: 'repo-docs' },
  rules: {
    'relative-links': {
      meta: { type: 'problem', schema: [], messages: { broken: 'Broken repository link at {{link}}' } },
      create(context) {
        return {
          Program(node) {
            const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))

            for (const link of brokenRelativeLinks(root)) {
              context.report({ node, messageId: 'broken', data: { link } })
            }
          },
        }
      },
    },
  },
}

export function readmeFigurePaths(markdown: string): ReadonlySet<string> {
  const paths = new Set<string>()

  function add(source: string): string {
    const path = source.startsWith('figures/') ? `./${source}` : source

    if (/^\.\/figures\/[^/]*\.png$/.test(path)) {
      paths.add(path)
    }

    return ''
  }

  Bun.markdown.render(markdown, {
    image(_alt, { src }) {
      return add(src)
    },
    link(_text, { href }) {
      return add(href)
    },
  })
  return paths
}

export function readmeFigurePaths(markdown: string): ReadonlySet<string> {
  const paths = new Set<string>()
  Bun.markdown.render(markdown, {
    image(_alt, { src }) {
      const path = src.startsWith('figures/') ? `./${src}` : src
      if (/^\.\/figures\/[\w-]+\.png$/.test(path)) {
        paths.add(path)
      }
      return ''
    },
  })
  return paths
}

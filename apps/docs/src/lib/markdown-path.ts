/** The Markdown twin of a site pathname. */
export function markdownPath(pathname: string): string {
  if (pathname === '/') {
    return '/index.md'
  }

  const page = pathname.replace(/\/$/, '')
  return page.endsWith('.md') ? page : `${page}.md`
}

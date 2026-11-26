/** The Markdown twin of a site pathname. */
export function markdownPath(pathname: string): string {
  if (pathname === '/') {
    return '/index.md'
  }

  const page = pathname.replace(/\/$/, '')

  return page.endsWith('.md') ? page : `${page}.md`
}

/** Both the page twins and Starlight's LLM bundles render components for plain text. */
export function isTextExport(pathname: string): boolean {
  return pathname.endsWith('.md') || pathname.endsWith('.txt')
}

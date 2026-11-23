import { existsSync } from 'node:fs'
import path from 'node:path'

const referenceRoot = path.resolve(process.cwd(), 'src/content/docs/reference/knotkit')
const kinds = ['functions', 'variables', 'classes', 'interfaces', 'type-aliases'] as const

/**
 * The API reference page for one export, or the module's reference index when
 * TypeDoc wrote no page of its own for it. Starlight lowercases the slug.
 */
export function referenceUrl(moduleName: string, exportName: string): string {
  for (const kind of kinds) {
    if (existsSync(path.join(referenceRoot, moduleName, kind, `${exportName}.md`))) {
      return `/reference/knotkit/${moduleName}/${kind}/${exportName.toLowerCase()}/`
    }
  }

  return `/reference/knotkit/${moduleName}/`
}

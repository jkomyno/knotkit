import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export function emitGeneratedFile(
  target: string,
  contents: string | Uint8Array,
  check: boolean,
): 'unchanged' | 'drifted' | 'written' {
  const bytes = typeof contents === 'string' ? new TextEncoder().encode(contents) : contents

  if (existsSync(target) && readFileSync(target).equals(bytes)) {
    return 'unchanged'
  }

  if (check) {
    return 'drifted'
  }

  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, bytes)
  return 'written'
}

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { repoRoot } from './repo'

/** Hash file names and working-tree contents, including additions and deletions between commits. */
export function buildInputKey(inputs: string[], context: readonly unknown[] = []): string | undefined {
  if (!Bun.which('git')) {
    return undefined
  }

  const files = Bun.spawnSync(
    ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...inputs],
    {
      cwd: repoRoot,
    },
  )

  if (files.exitCode !== 0) {
    return undefined
  }

  const hash = new Bun.CryptoHasher('sha256')

  hash.update(JSON.stringify([Bun.version, process.platform, process.arch, context]))

  for (const file of files.stdout.toString().split('\0').filter(Boolean).toSorted()) {
    const absolute = path.join(repoRoot, file)

    if (existsSync(absolute)) {
      hash
        .update(file)
        .update('\0')
        .update(Bun.SHA256.hash(readFileSync(absolute)))
    }
  }

  return hash.digest('hex')
}

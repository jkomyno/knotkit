import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { brokenRelativeLinks } from './relative-links.mjs'

test('checks rendered repository links against both Git and the working tree', () => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'knotkit-links-')))

  try {
    execFileSync('git', ['init', '--quiet'], { cwd: root })
    writeFileSync(path.join(root, 'file with spaces.md'), '')
    writeFileSync(path.join(root, 'deleted.md'), '')
    symlinkSync('file with spaces.md', path.join(root, 'alias.md'))
    execFileSync('git', ['add', '.'], { cwd: root })
    rmSync(path.join(root, 'deleted.md'))
    writeFileSync(path.join(root, 'draft.md'), '')
    writeFileSync(
      path.join(root, 'guide.mdx'),
      [
        '[tracked](file%20with%20spaces.md?view=1#example) [alias](alias.md) [local](#x) [external](https://example.org)',
        '![figure](missing.png)',
        '[reference][draft]',
        '',
        '[draft]: draft.md',
        '',
        '<a href="deleted.md">deleted from the checkout</a>',
        '',
        '```md',
        '[sample](also-missing.md)',
        '```',
        '',
        '[escape](../outside.md)',
        '',
        '<Aside>',
        '[nested](broken.md)',
        '</Aside>',
        '<Figure src="./missing.svg" />',
        '',
        '<Aside>[inline](inline-missing.md)</Aside>',
      ].join('\n'),
    )
    expect(brokenRelativeLinks(root)).toEqual([
      'guide.mdx:2: missing.png',
      'guide.mdx:5: draft.md',
      'guide.mdx:7: deleted.md',
      'guide.mdx:13: ../outside.md',
      'guide.mdx:16: broken.md',
      'guide.mdx:18: ./missing.svg',
      'guide.mdx:20: inline-missing.md',
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// Rebuild `expected.json`, the frozen bytes the runtime conformance cases assert under Bun and the webview.
// Run from `packages/scalar-sketch`: `bun run test:runtime:capture`. Then re-run the scalar-sketch evaluation
// (`bun run evaluate`) so the committed report re-pins `runtimeFixtureSha256` to the new file.
import { writeFileSync } from 'node:fs'
import { type RuntimeExpected, captureRuntimeExpected } from './cases'

const expected: RuntimeExpected = captureRuntimeExpected()

writeFileSync(new URL('./expected.json', import.meta.url), `${JSON.stringify(expected, null, 2)}\n`)

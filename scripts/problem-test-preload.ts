// Each isolated Bun test file uses the same deadline as its Vitest project on Node.
import { describe, expect, it, setDefaultTimeout, test } from 'bun:test'
import path from 'node:path'
import { expectTypeOf, vi } from 'vitest'
import type { ViteUserConfig } from 'vitest/config'

const problems = path.resolve(import.meta.dir, '../problems')
const [problem, , suite] = path.relative(problems, Bun.main).split(path.sep)
const config: { default: ViteUserConfig } = await import(path.join(problems, problem, 'vitest.config.ts'))
const project = config.default.test?.projects?.find(
  (entry) => typeof entry === 'object' && 'test' in entry && entry.test?.name === suite,
)

if (typeof project !== 'object' || !('test' in project)) {
  throw new Error(`No test project for ${Bun.main}`)
}

setDefaultTimeout(project.test?.testTimeout ?? 5000)

// Shared test helpers also use the globals configured by Vitest.
Object.assign(globalThis, { describe, expect, expectTypeOf, it, test, vi })

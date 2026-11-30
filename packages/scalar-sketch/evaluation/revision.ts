import { execFileSync } from 'node:child_process'
import { arch, cpus, release, totalmem, type } from 'node:os'
import { fileURLToPath } from 'node:url'
import manifest from '../../package.json' with { type: 'json' }
import type { EvaluationEnvironment } from './protocol.ts'

export const REPOSITORY_ROOT: string = fileURLToPath(new URL('../../..', import.meta.url)).replace(/\/+$/, '')
export const EVALUATION_PACKAGE_VERSION: string = manifest.version
export const EVALUATION_GIT_HEAD: string = git('rev-parse', 'HEAD')
export const EVALUATION_SOURCE_REVISION: string = git('describe', '--always', '--abbrev=12', '--dirty', '--exclude=*')
export const EVALUATION_OUTPUT_RELATIVE: string = `evidence/evaluations/scalar-sketch/${EVALUATION_PACKAGE_VERSION}/${EVALUATION_SOURCE_REVISION}`
export const KNOTKIT_EVALUATION_REVISION: string = `knotkit@${EVALUATION_PACKAGE_VERSION}+${EVALUATION_SOURCE_REVISION}`

function git(...args: string[]): string {
  return execFileSync('git', ['-C', REPOSITORY_ROOT, ...args], { encoding: 'utf8' }).trim()
}

export function machineEnvironment(): Omit<EvaluationEnvironment, 'runtimeVersion' | 'engine'> {
  const cores = cpus()

  return {
    os: `${type()} ${release()} ${arch()}`,
    cpu: cores[0]?.model ?? 'unknown CPU',
    logicalCores: cores.length,
    memoryBytes: totalmem(),
    powerPolicy: 'system performance policy not independently pinned',
  }
}

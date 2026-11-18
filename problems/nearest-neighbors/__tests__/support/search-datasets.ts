import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { exhaustiveFlat, type Vector } from '../../src/index'
import { loadFixtures } from './fixtures'
import { K } from './workloads'

export interface LabeledQueries {
  readonly queries: readonly Vector[]
  readonly truth: readonly Set<number>[]
}

interface Dataset {
  readonly vectors: readonly Vector[]
  readonly calibration: LabeledQueries
  readonly heldOut: LabeledQueries
}

/** Read the three byte-pinned TexMex records, verifying the file's row dimensions and content. */
function siftRows(dir: string, name: string, dimensions: number, sha256: string): number[][] {
  const bytes = readFileSync(join(dir, name))
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`Unexpected SIFT10K file: ${name}`)
  const rows: number[][] = []
  for (let pos = 0; pos < bytes.length; pos += 4 * (dimensions + 1)) {
    if (bytes.readInt32LE(pos) !== dimensions) throw new Error(`Invalid row at byte ${pos} in ${name}`)
    rows.push(
      Array.from({ length: dimensions }, (_, i) => {
        const offset = pos + 4 * (1 + i)
        return name.endsWith('.ivecs') ? bytes.readInt32LE(offset) : bytes.readFloatLE(offset)
      }),
    )
  }
  return rows
}

export function searchDataset(directory?: string): Dataset {
  if (directory !== undefined) {
    const vectors = siftRows(
      directory,
      'siftsmall_base.fvecs',
      128,
      '1e90414a3254361aba48a0d58e461f7661fb135dabb3da985290e94de8f60fe0',
    )
    const queries = siftRows(
      directory,
      'siftsmall_query.fvecs',
      128,
      '095af38bda2741be721447ba97e9286fa918ece946be92a9ae133276eddc1a10',
    )
    const labels = siftRows(
      directory,
      'siftsmall_groundtruth.ivecs',
      100,
      'b0717bf276111a166f14dcc2653fd04465b2afd6d34c72be641b622cf99f95ae',
    )
    const split = (parity: number): LabeledQueries => ({
      queries: queries.filter((_, i) => i % 2 === parity),
      truth: labels.filter((_, i) => i % 2 === parity).map((ids) => new Set(ids.slice(0, K))),
    })
    return { vectors, calibration: split(0), heldOut: split(1) }
  }
  const fixture = loadFixtures()[0]
  const { vectors, queries: calibration } = fixture.load(20_261_121)
  const { queries: heldOut } = fixture.load(20_261_123)
  const exact = exhaustiveFlat(vectors)
  const split = (queries: readonly Vector[]): LabeledQueries => ({
    queries,
    truth: queries.map((q) => new Set(exact.search(q, K).neighbors.map((hit) => hit.id))),
  })
  return { vectors, calibration: split(calibration), heldOut: split(heldOut) }
}

/** Optional path to the byte-pinned SIFT fixture for either benchmark. */
export function siftDirectory(args: readonly string[]): string | undefined {
  const i = args.indexOf('--sift')
  if (i < 0) return undefined
  const path = args[i + 1]
  if (!path || path.startsWith('--')) throw new Error('--sift requires the extracted siftsmall directory')
  return path
}

import { pageCache } from './injectables'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { invalidOptions, NearestNeighborsInvalidInputError } from './errors'

export const PAGE_BYTES = 4096
export const PARALLEL_READS = 4

export interface DiskOptions {
  /** Cap on resident numerical index data and its page cache. Build memory, query scratch, and runtime overhead are separate. */
  readonly ramBudgetBytes: number
  /** Optional platform-specific setup on the borrowed file descriptor, before the first write. */
  readonly configureFile?: (fd: number) => void
}

export interface RecordReader {
  readonly pageReads: number
  /** Fetch only blocks containing requested rows, coalescing duplicates in this call. */
  readonly visit: (
    rows: readonly number[],
    visit: (row: number, buffer: Uint8Array, offset: number) => void,
  ) => Promise<void>
}

export interface RecordFile {
  readonly cacheBytes: number
  readonly fileBytes: number
  readonly read: <T>(work: (reader: RecordReader) => Promise<T>) => Promise<T>
  readonly close: () => Promise<void>
}

export function assertResidentBudget(bytes: number, budget: number): void {
  if (!Number.isSafeInteger(budget) || budget < bytes)
    throw invalidOptions(`resident index data needs ${bytes} bytes, budget is ${budget}`)
}

function incomplete(message: string): NearestNeighborsInvalidInputError {
  return new NearestNeighborsInvalidInputError('INCOMPLETE_IO', message)
}

/** Temporary file with aligned fixed-size records. Oversized rows occupy a multiple of 4 KiB. */
export async function recordFile(
  count: number,
  recordBytes: number,
  writeRow: (id: number, buffer: Uint8Array, offset: number) => void,
  cacheBudget: number,
  configureFile?: (fd: number) => void,
): Promise<RecordFile> {
  const stride = Math.ceil(recordBytes / 8) * 8
  const blockBytes = Math.ceil(stride / PAGE_BYTES) * PAGE_BYTES
  const rowsPerBlock = Math.floor(blockBytes / stride)
  const blocks = Math.ceil(count / rowsPerBlock)
  const capacity = Math.min(blocks, Math.floor(cacheBudget / blockBytes))
  const cache = pageCache(capacity)
  const dir = await mkdtemp(join(tmpdir(), 'knotkit-neighbors-'))
  const file = await open(join(dir, 'records'), 'wx+').catch(async (error: unknown) => {
    await rm(dir, { recursive: true, force: true })
    throw error
  })
  async function dispose(): Promise<void> {
    try {
      await file.close()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
  try {
    configureFile?.(file.fd)
    const buffer = new Uint8Array(blockBytes)
    for (let b = 0; b < blocks; b += 1) {
      buffer.fill(0)
      const start = b * rowsPerBlock
      const end = Math.min(start + rowsPerBlock, count)
      for (let i = start; i < end; i += 1) writeRow(i, buffer, (i - start) * stride)
      let offset = 0
      while (offset < blockBytes) {
        const { bytesWritten } = await file.write(buffer, offset, blockBytes - offset, b * blockBytes + offset)
        if (bytesWritten === 0) throw incomplete('File write made no progress')
        offset += bytesWritten
      }
    }
    await file.sync()
  } catch (error) {
    await dispose()
    throw error
  }

  async function readBlock(block: number): Promise<Uint8Array> {
    const buffer = new Uint8Array(blockBytes)
    let offset = 0
    while (offset < blockBytes) {
      const { bytesRead } = await file.read(buffer, offset, blockBytes - offset, block * blockBytes + offset)
      if (bytesRead === 0) throw incomplete('Unexpected end of record file')
      offset += bytesRead
    }
    return buffer
  }

  const active = new Set<Promise<unknown>>()
  let closing: Promise<void> | undefined
  async function read<T>(work: (reader: RecordReader) => Promise<T>): Promise<T> {
    if (closing) throw new NearestNeighborsInvalidInputError('INDEX_CLOSED', 'The disk index is closed')
    let pageReads = 0
    const reader: RecordReader = {
      get pageReads() {
        return pageReads
      },
      async visit(rows, visit) {
        const groups = new Map<number, number[]>()
        for (const row of rows) {
          const block = Math.floor(row / rowsPerBlock)
          const group = groups.get(block)
          if (group) group.push(row)
          else groups.set(block, [row])
        }
        const entries = Array.from(groups)
        for (let start = 0; start < entries.length; start += PARALLEL_READS) {
          const batch = entries.slice(start, start + PARALLEL_READS)
          const completed = await Promise.allSettled(
            batch.map(async ([block, ids]) => {
              const cached = cache?.peek(block)
              if (cached) return { block, buffer: cached, ids }
              const buffer = await readBlock(block)
              pageReads += blockBytes / PAGE_BYTES
              return { block, buffer, ids }
            }),
          )
          for (const result of completed) {
            if (result.status === 'rejected') throw result.reason
            const { block, buffer, ids } = result.value
            cache?.set(block, buffer)
            for (const row of ids) visit(row, buffer, (row % rowsPerBlock) * stride)
          }
        }
      },
    }
    const task = work(reader)
    active.add(task)
    try {
      return await task
    } finally {
      active.delete(task)
    }
  }
  function close(): Promise<void> {
    closing ??= Promise.allSettled(active).then(() => {
      cache?.clear()
      return dispose()
    })
    return closing
  }
  return { cacheBytes: capacity * blockBytes, fileBytes: blocks * blockBytes, read, close }
}

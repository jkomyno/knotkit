import { pageCache } from './injectables'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { invalidOptions, NearestNeighborsInvalidInputError } from './errors'
import { snapshotCoordinates, type Vector } from './search'

export const PAGE_BYTES = 4096
export const PARALLEL_READS = 4
const WRITE_BYTES = 256 * 1024

export interface DiskOptions {
  /** Cap on resident numerical index data and its page cache. Build memory, query scratch, and runtime overhead are separate. */
  readonly ramBudgetBytes: number
  /** Optional platform-specific setup on the borrowed file descriptor, before the first write. */
  readonly configureFile?: (fd: number) => void
}

export interface RecordReader {
  readonly pageReads: number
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

export interface RecordRows {
  readonly count: number
  readonly recordBytes: number
  readonly writeRow: (id: number, buffer: Uint8Array, offset: number) => void
}

export function recordCoordinates(bytes: Uint8Array, offset: number, dimensions: number): Float64Array {
  return new Float64Array(bytes.buffer, bytes.byteOffset + offset, dimensions)
}

export function writeVectorRecords(
  vectors: readonly Vector[],
  dimensions: number,
  ids: Uint32Array,
  options: DiskOptions,
  residentBytes: number,
): Promise<RecordFile> {
  const coordinates = snapshotCoordinates(vectors, dimensions)

  return recordFile(
    {
      count: ids.length,
      recordBytes: dimensions * Float64Array.BYTES_PER_ELEMENT,
      writeRow: (row, bytes, offset) => {
        const start = ids[row] * dimensions

        recordCoordinates(bytes, offset, dimensions).set(coordinates.subarray(start, start + dimensions))
      },
    },
    options,
    residentBytes,
  )
}

export function assertResidentBudget(bytes: number, budget: number): void {
  if (!Number.isSafeInteger(budget) || budget < bytes) {
    throw invalidOptions(`resident index data needs ${bytes} bytes, budget is ${budget}`)
  }
}

function incomplete(message: string): NearestNeighborsInvalidInputError {
  return new NearestNeighborsInvalidInputError('INCOMPLETE_IO', message)
}

export async function recordFile(
  { count, recordBytes, writeRow }: RecordRows,
  { ramBudgetBytes, configureFile }: DiskOptions,
  residentBytes: number,
): Promise<RecordFile> {
  const cacheBudget = ramBudgetBytes - residentBytes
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
    const blocksPerWrite = Math.max(1, Math.min(blocks, Math.floor(WRITE_BYTES / blockBytes)))
    const buffer = new Uint8Array(blocksPerWrite * blockBytes)

    for (let first = 0; first < blocks; first += blocksPerWrite) {
      const last = Math.min(first + blocksPerWrite, blocks)

      buffer.fill(0)

      for (let b = first; b < last; b += 1) {
        const start = b * rowsPerBlock
        const end = Math.min(start + rowsPerBlock, count)

        for (let i = start; i < end; i += 1) {
          writeRow(i, buffer, (b - first) * blockBytes + (i - start) * stride)
        }
      }

      const length = (last - first) * blockBytes

      let offset = 0

      while (offset < length) {
        const { bytesWritten } = await file.write(buffer, offset, length - offset, first * blockBytes + offset)

        if (bytesWritten === 0) {
          throw incomplete('File write made no progress')
        }

        offset += bytesWritten
      }
    }
  } catch (error) {
    await dispose()
    throw error
  }

  async function readBlock(block: number): Promise<Uint8Array> {
    const buffer = new Uint8Array(blockBytes)

    let offset = 0

    while (offset < blockBytes) {
      const { bytesRead } = await file.read(buffer, offset, blockBytes - offset, block * blockBytes + offset)

      if (bytesRead === 0) {
        throw incomplete('Unexpected end of record file')
      }

      offset += bytesRead
    }

    return buffer
  }

  const active = new Set<Promise<unknown>>()

  let closing: Promise<void> | undefined

  async function read<T>(work: (reader: RecordReader) => Promise<T>): Promise<T> {
    if (closing) {
      throw new NearestNeighborsInvalidInputError('INDEX_CLOSED', 'The disk index is closed')
    }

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

          if (group) {
            group.push(row)
          } else {
            groups.set(block, [row])
          }
        }

        const entries = Array.from(groups)

        for (let start = 0; start < entries.length; start += PARALLEL_READS) {
          const batch = entries.slice(start, start + PARALLEL_READS)
          const completed = await Promise.allSettled(
            batch.map(async ([block, ids]) => {
              const cached = cache?.peek(block)

              if (cached) {
                return { block, buffer: cached, ids }
              }

              const buffer = await readBlock(block)

              pageReads += blockBytes / PAGE_BYTES
              return { block, buffer, ids }
            }),
          )

          for (const result of completed) {
            if (result.status === 'rejected') {
              throw result.reason
            }

            const { block, buffer, ids } = result.value

            cache?.set(block, buffer)

            for (const row of ids) {
              visit(row, buffer, (row % rowsPerBlock) * stride)
            }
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

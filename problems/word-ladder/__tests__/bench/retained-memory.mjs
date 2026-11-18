// Bundle from the repository root as described in the README, then run Node with --expose-gc.
import { readFileSync } from 'node:fs'
import { implicitWordGraph, parseWords } from '../../src/index'

const dictionary = parseWords(readFileSync(process.argv[2], 'utf8'))
const copies = 16

function retainedBytes() {
  globalThis.gc()
  globalThis.gc()
  const { heapUsed, arrayBuffers } = process.memoryUsage()

  return heapUsed + arrayBuffers
}

const before = retainedBytes()
const graphs = Array.from({ length: copies }, () => implicitWordGraph(dictionary))
const after = retainedBytes()

// Keep every graph reachable across the measurement.
console.log({
  graphs: graphs.length,
  vertices: graphs.at(-1).adjacency.vertexCount,
  bytesPerGraph: (after - before) / copies,
})

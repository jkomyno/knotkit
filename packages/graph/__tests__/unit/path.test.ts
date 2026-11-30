import { describe, expect, it } from 'bun:test'
import { breadthFirstSearch, compressedSparseRowGraph, path } from '../../src'
import { captureError, invalidInput } from './helpers/harness'

describe('path', () => {
  const graph = compressedSparseRowGraph({
    vertexCount: 4,
    directed: true,
    weighted: false,
    edges: [
      [0, 1],
      [1, 2],
    ],
  })
  const result = breadthFirstSearch(graph, { sources: [0] })

  it('lists the vertices from the source to the target', () => {
    expect(path(result, 2)).toStrictEqual(Int32Array.of(0, 1, 2))
    expect(path(result, 0)).toStrictEqual(Int32Array.of(0))
  })

  it('returns undefined for an unreached target', () => {
    expect(path(result, 3)).toBeUndefined()
  })

  it('rejects a target outside the result', () => {
    expect(captureError(() => path(result, 4))).toEqual(invalidInput('INVALID_VERTEX'))
  })
})

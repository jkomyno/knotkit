import { type TraceBatch, type TraceShape, compactionTrace } from 'src/trace'

export function loadFixtures(): ReadonlyArray<{
  readonly name: TraceShape
  readonly load: () => readonly TraceBatch[]
}> {
  return [
    { name: 'insert-only', load: () => compactionTrace('insert-only') },
    { name: 'update-heavy', load: () => compactionTrace('update-heavy') },
  ]
}

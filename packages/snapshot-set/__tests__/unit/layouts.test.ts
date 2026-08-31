import { describe, expect, it } from 'vitest'
import { SNAPSHOT_SET_KINDS, snapshotSet } from 'src'

describe('SNAPSHOT_SET_KINDS', () => {
  it('covers every kind a factory in this package reports', () => {
    expect([...SNAPSHOT_SET_KINDS]).toEqual([snapshotSet<string>().kind])
  })
})

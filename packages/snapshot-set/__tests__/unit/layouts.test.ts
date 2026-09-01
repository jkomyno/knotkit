import { describe, expect, it } from 'vitest'
import { SNAPSHOT_SET_KINDS, SNAPSHOT_SET_LAYOUTS, snapshotSet } from 'src'

describe('SNAPSHOT_SET_KINDS', () => {
  it('covers every kind a factory in this package reports', () => {
    expect([...SNAPSHOT_SET_KINDS]).toEqual([snapshotSet<string>().kind])
  })
})

describe('SNAPSHOT_SET_LAYOUTS', () => {
  it('is frozen and covers every declared kind', () => {
    expect(Object.isFrozen(SNAPSHOT_SET_LAYOUTS)).toBe(true)
    expect(Object.keys(SNAPSHOT_SET_LAYOUTS)).toEqual(SNAPSHOT_SET_KINDS)
    expect(SNAPSHOT_SET_LAYOUTS['version-chain'](['a']).kind).toBe('version-chain')
  })
})

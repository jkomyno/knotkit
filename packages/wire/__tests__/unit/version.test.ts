import { describe, expect, it } from 'bun:test'
import manifest from '../../../package.json' with { type: 'json' }
import { KNOTKIT_PACKAGE_VERSION } from '../../src'

describe('KNOTKIT_PACKAGE_VERSION', () => {
  it('is the version of the published manifest', () => {
    expect(KNOTKIT_PACKAGE_VERSION).toBe(manifest.version)
  })
})

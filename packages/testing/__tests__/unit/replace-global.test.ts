import { describe, expect, it } from 'bun:test'
import { captureError, replaceGlobal } from '../../src'

describe('replaceGlobal', () => {
  it('replaces a global and restores its original descriptor', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'SharedArrayBuffer')
    const restore = replaceGlobal('SharedArrayBuffer', undefined)

    expect(typeof SharedArrayBuffer).toBe('undefined')
    restore()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'SharedArrayBuffer')).toEqual(original)
  })

  it('deletes a global that did not exist before', () => {
    const restore = replaceGlobal('knotkitReplaceGlobalProbe', 1)

    expect(Reflect.get(globalThis, 'knotkitReplaceGlobalProbe')).toBe(1)
    restore()
    expect(Object.hasOwn(globalThis, 'knotkitReplaceGlobalProbe')).toBe(false)
  })

  it('restores once however many times the restore runs', () => {
    const original = globalThis.Int32Array
    const restore = replaceGlobal('Int32Array', Float64Array)

    restore()
    restore()
    expect(globalThis.Int32Array).toBe(original)
  })

  it('refuses a non-configurable global with NON_CONFIGURABLE_GLOBAL', () => {
    expect(captureError(() => replaceGlobal('undefined', 1))).toMatchObject({
      moduleName: 'knotkit/testing',
      code: 'NON_CONFIGURABLE_GLOBAL',
    })
  })
})

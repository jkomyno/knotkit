import { describe, expect, it } from 'vitest'
import {
  BINARY_HEAP_KINDS,
  BINARY_HEAP_LAYOUTS,
  BINARY_PRIORITY_QUEUE_KINDS,
  BINARY_PRIORITY_QUEUE_LAYOUTS,
  K_HEAP_KINDS,
  K_HEAP_LAYOUTS,
  K_PRIORITY_QUEUE_KINDS,
  K_PRIORITY_QUEUE_LAYOUTS,
  numberOrder,
} from 'src'

describe('BINARY_HEAP_LAYOUTS', () => {
  it('holds one factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(BINARY_HEAP_LAYOUTS).toSorted()).toEqual([...BINARY_HEAP_KINDS].toSorted())

    for (const [kind, create] of Object.entries(BINARY_HEAP_LAYOUTS)) {
      expect(create(numberOrder).kind).toBe(kind)
    }
  })
})

describe('K_HEAP_LAYOUTS', () => {
  it('holds one arity-first factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(K_HEAP_LAYOUTS).toSorted()).toEqual([...K_HEAP_KINDS].toSorted())

    for (const [kind, create] of Object.entries(K_HEAP_LAYOUTS)) {
      expect(create(4, numberOrder).kind).toBe(kind)
    }
  })
})

describe('BINARY_PRIORITY_QUEUE_LAYOUTS', () => {
  it('holds one factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(BINARY_PRIORITY_QUEUE_LAYOUTS).toSorted()).toEqual([...BINARY_PRIORITY_QUEUE_KINDS].toSorted())

    for (const [kind, create] of Object.entries(BINARY_PRIORITY_QUEUE_LAYOUTS)) {
      expect(create<number, string>(numberOrder).kind).toBe(kind)
    }
  })
})

describe('K_PRIORITY_QUEUE_LAYOUTS', () => {
  it('holds one arity-first factory per kind, each reporting the kind it is keyed by', () => {
    expect(Object.keys(K_PRIORITY_QUEUE_LAYOUTS).toSorted()).toEqual([...K_PRIORITY_QUEUE_KINDS].toSorted())

    for (const [kind, create] of Object.entries(K_PRIORITY_QUEUE_LAYOUTS)) {
      expect(create<number, string>(4, numberOrder).kind).toBe(kind)
    }
  })
})

describe('the layout tables', () => {
  it('reject mutation, so a caller cannot swap a layout for every other caller', () => {
    for (const table of [
      BINARY_HEAP_LAYOUTS,
      K_HEAP_LAYOUTS,
      BINARY_PRIORITY_QUEUE_LAYOUTS,
      K_PRIORITY_QUEUE_LAYOUTS,
    ]) {
      expect(Object.isFrozen(table)).toBe(true)
    }
  })
})

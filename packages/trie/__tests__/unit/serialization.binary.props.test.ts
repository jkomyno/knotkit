import { test } from 'vitest'
import { encodeStringTable, serializeEnvelope, uint32Codec } from '@knotkit/wire'
import fc from 'fast-check'
import { SEGMENTED_TRIE_KINDS, SEGMENTED_TRIE_LAYOUTS, deserializeSegmentedTrie, serializeSegmentedTrie } from 'src'

const keysArbitrary = fc.uniqueArray(fc.array(fc.string({ maxLength: 8 }), { maxLength: 5 }), {
  maxLength: 50,
  selector: (segments) => JSON.stringify(segments),
})

describe.each(SEGMENTED_TRIE_KINDS)('%s binary serialization', (sourceKind) => {
  test('preserves entry order and reaches a byte fixed point', () => {
    fc.assert(
      fc.property(keysArbitrary, (keys) => {
        const entries = keys.map((segments, value) => ({ segments, value }))
        const source = SEGMENTED_TRIE_LAYOUTS[sourceKind](entries)
        const bytes = serializeSegmentedTrie(source, uint32Codec)
        const restored = deserializeSegmentedTrie(bytes, { codec: uint32Codec })
        const serializedAgain = serializeSegmentedTrie(restored, uint32Codec)

        return equalEntries([...source.entries()], [...restored.entries()]) && equalBytes(bytes, serializedAgain)
      }),
    )
  })

  test('preserves entry order when restored into every layout', () => {
    fc.assert(
      fc.property(keysArbitrary, (keys) => {
        const entries = keys.map((segments, value) => ({ segments, value }))
        const source = SEGMENTED_TRIE_LAYOUTS[sourceKind](entries)

        return SEGMENTED_TRIE_KINDS.every((targetKind) => {
          const restored = deserializeSegmentedTrie(serializeSegmentedTrie(source, uint32Codec), {
            codec: uint32Codec,
            create: SEGMENTED_TRIE_LAYOUTS[targetKind],
          })
          return equalEntries([...source.entries()], [...restored.entries()])
        })
      }),
    )
  })
})

function equalEntries(
  left: readonly { readonly segments: readonly string[]; readonly value: number }[],
  right: readonly { readonly segments: readonly string[]; readonly value: number }[],
): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

const tableKeysArbitrary = fc.uniqueArray(fc.array(fc.string({ maxLength: 3 }), { maxLength: 4 }), {
  maxLength: 20,
  selector: (segments) => JSON.stringify(segments),
})

describe('deserializeSegmentedTrie', () => {
  test('accepts exactly the node and string tables the canonical reference model accepts', () => {
    fc.assert(
      fc.property(tableKeysArbitrary, fc.nat(3), fc.nat(1023), fc.nat(1023), (keys, mutation, first, second) => {
        const table = buildReferenceTable(keys)
        const rows = mutateRows(table.rows, table.strings, mutation, first, second)
        const strings = mutateStrings(table.strings, mutation, first, second)
        const bytes = referenceArtifact(strings, rows)

        let accepted = true
        try {
          deserializeSegmentedTrie(bytes, { codec: uint32Codec })
        } catch {
          accepted = false
        }

        return accepted === isCanonicalTable(rows, strings)
      }),
    )
  })
})

interface ReferenceRow {
  readonly parent: number
  readonly segment: number
  readonly hasValue: boolean
}

interface ReferenceTable {
  readonly strings: readonly string[]
  readonly rows: readonly ReferenceRow[]
}

interface ReferenceNode {
  readonly children: Map<string, ReferenceNode>
  readonly segmentIndex: number
  hasValue: boolean
}

/** The pre-optimization canonical encoder, kept as the decode oracle. */
function buildReferenceTable(keys: readonly (readonly string[])[]): ReferenceTable {
  const root: ReferenceNode = { children: new Map(), segmentIndex: -1, hasValue: false }
  const strings: string[] = []
  const stringIndices = new Map<string, number>()
  for (const key of keys) {
    let node = root
    for (const segment of key) {
      let segmentIndex = stringIndices.get(segment)
      if (segmentIndex === undefined) {
        segmentIndex = strings.length
        stringIndices.set(segment, segmentIndex)
        strings.push(segment)
      }
      let child = node.children.get(segment)
      if (child === undefined) {
        child = { children: new Map(), segmentIndex, hasValue: false }
        node.children.set(segment, child)
      }
      node = child
    }
    node.hasValue = true
  }

  const rows: ReferenceRow[] = []
  const pending: { readonly node: ReferenceNode; readonly parent: number; readonly segment: number }[] = [
    { node: root, parent: -1, segment: -1 },
  ]
  while (pending.length > 0) {
    const current = pending.pop() as (typeof pending)[number]
    const index = rows.length
    rows.push({ parent: current.parent, segment: current.segment, hasValue: current.node.hasValue })
    const children = [...current.node.children.values()]
    for (let childIndex = children.length - 1; childIndex >= 0; childIndex -= 1) {
      const child = children[childIndex]
      pending.push({ node: child, parent: index, segment: child.segmentIndex })
    }
  }
  return { strings, rows }
}

/** Whether rebuilding the resolved keys reproduces exactly these tables. */
function isCanonicalTable(rows: readonly ReferenceRow[], strings: readonly string[]): boolean {
  for (let index = 1; index < rows.length; index += 1) {
    if (rows[index].parent < 0 || rows[index].parent >= index) {
      return false
    }
    if (rows[index].segment < 0 || rows[index].segment >= strings.length) {
      return false
    }
  }

  const depths = Array.from<number>({ length: rows.length }).fill(0)
  for (let index = 1; index < rows.length; index += 1) {
    depths[index] = depths[rows[index].parent] + 1
  }
  const keys: string[][] = []
  for (let index = 0; index < rows.length; index += 1) {
    if (!rows[index].hasValue) {
      continue
    }
    const key = Array.from<string>({ length: depths[index] }).fill('')
    let cursor = index
    for (let segmentIndex = key.length - 1; segmentIndex >= 0; segmentIndex -= 1) {
      key[segmentIndex] = strings[rows[cursor].segment]
      cursor = rows[cursor].parent
    }
    keys.push(key)
  }
  const distinctKeys = new Set(keys.map((key) => JSON.stringify(key)))
  if (distinctKeys.size !== keys.length) {
    return false
  }

  const canonical = buildReferenceTable(keys)
  return (
    canonical.strings.length === strings.length &&
    canonical.strings.every((value, index) => value === strings[index]) &&
    canonical.rows.length === rows.length &&
    canonical.rows.every(
      (row, index) =>
        row.parent === rows[index].parent &&
        row.segment === rows[index].segment &&
        row.hasValue === rows[index].hasValue,
    )
  )
}

function mutateRows(
  rows: readonly ReferenceRow[],
  strings: readonly string[],
  mutation: number,
  first: number,
  second: number,
): readonly ReferenceRow[] {
  if (rows.length < 2) {
    return rows
  }
  const mutated = [...rows]
  const target = 1 + (first % (rows.length - 1))
  if (mutation === 0) {
    const other = 1 + (second % (rows.length - 1))
    mutated[target] = rows[other]
    mutated[other] = rows[target]
  } else if (mutation === 1) {
    mutated[target] = { ...rows[target], parent: second % target }
  } else if (mutation === 2 && strings.length > 0) {
    mutated[target] = { ...rows[target], segment: second % strings.length }
  }
  return mutated
}

function mutateStrings(strings: readonly string[], mutation: number, first: number, second: number): readonly string[] {
  if (mutation !== 3 || strings.length < 2) {
    return strings
  }
  const mutated = [...strings]
  const target = first % strings.length
  const other = second % strings.length
  mutated[target] = strings[other]
  mutated[other] = strings[target]
  return mutated
}

/** Assemble a width-1 binary artifact directly from candidate tables. */
function referenceArtifact(strings: readonly string[], rows: readonly ReferenceRow[]): Uint8Array {
  const entryCount = rows.filter((row) => row.hasValue).length
  const header = new Uint8Array(24)
  const headerView = new DataView(header.buffer)
  headerView.setUint8(0, 1)
  headerView.setUint8(1, 1)
  headerView.setUint8(2, 1)
  headerView.setUint32(4, rows.length, true)
  headerView.setUint32(8, entryCount, true)
  headerView.setUint32(12, strings.length, true)
  headerView.setUint16(18, 1, true)

  const nodes = new Uint8Array(rows.length * 3)
  for (let index = 0; index < rows.length; index += 1) {
    const offset = index * 3
    nodes[offset] = index === 0 ? 0xff : rows[index].parent
    nodes[offset + 1] = index === 0 ? 0xff : rows[index].segment
    nodes[offset + 2] = rows[index].hasValue ? 1 : 0
  }

  const values = new Uint8Array(entryCount * 4)
  const valueView = new DataView(values.buffer)
  for (let index = 0; index < entryCount; index += 1) {
    valueView.setUint32(index * 4, index, true)
  }

  return serializeEnvelope({
    magic: Uint8Array.of(0x4b, 0x4b, 0x54, 0x52),
    payloadVersion: 1,
    packageHeader: header,
    sections: [
      { tag: 1, bytes: encodeStringTable(strings) },
      { tag: 2, bytes: nodes },
      { tag: 3, bytes: values },
    ],
  })
}

import {
  type ElementCodec,
  type IntegerWidth,
  type WireSerializationCodeMap,
  assertDecodeBudget,
  chooseIntegerWidth,
  decodeElements,
  deserializeEnvelope,
  decodeStringTable,
  encodeInjectiveElements,
  serializeEnvelope,
  encodeStringTable,
  integerWidthMaximum,
  isElementCodec,
  mapWireSerializationError,
  readUnsigned,
  requireSection,
  wireFailureFactories,
  writeSemver,
  writeUnsigned,
} from '@knotkit/wire'
import * as z from 'zod/mini'
import { type TrieInvalidInputErrorCode, TrieInvalidInputError, TrieParseError } from '../errors'
import type { SegmentedTrie, SegmentedTrieEntry, SegmentedTrieFactory, SegmentedTrieKind } from '../segmented-trie'
import { TRIE_PACKAGE_VERSION } from '../version'
import { captureSegmentedTrie, rebuildSegmentedTrie } from './support'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x54, 0x52)
const PAYLOAD_VERSION = 1
const HEADER_BYTES = 24
const ROOT_SENTINEL = 0xffff_ffff
const STRINGS_SECTION = 1
const NODES_SECTION = 2
const VALUES_SECTION = 3

type TableWidth = Exclude<IntegerWidth, 8>

/** Maximum number of root and segment nodes staged by a trie decoder. */
export const TRIE_MAX_DECODE_NODES = 1_000_000

/** Maximum encoded string-table bytes accepted by a trie decoder. */
export const TRIE_MAX_DECODE_STRING_TABLE_BYTES: number = 64 * 1024 * 1024

/** Maximum total resolved key segments staged by a trie decoder. */
export const TRIE_MAX_DECODE_KEY_SEGMENTS = 4_000_000

/** Optional behavior for binary segmented-trie serialization. */
export interface SerializeSegmentedTrieOptions {
  /** Include a CRC-32 integrity section for accidental corruption detection. */
  readonly integrity?: boolean
}

/** Runtime inputs needed to decode a segmented trie's generic value run. */
export interface DeserializeSegmentedTrieOptions<V> {
  /** Codec matching the one used to serialize stored values. */
  readonly codec: ElementCodec<V>
  /** Optional validation applied to every decoded value. */
  readonly isValue?: (value: unknown) => value is V
  /** Restore into a layout other than the artifact's recorded kind. */
  readonly create?: SegmentedTrieFactory
}

const wireFailures = wireFailureFactories((code, detail) => new TrieParseError(code, detail))

/**
 * Serialize a segmented trie as a shared UTF-8 string table, a depth-first
 * parent-pointer node table, and a parallel terminal-value run.
 *
 * @throws {TrieInvalidInputError} With `MISSING_ELEMENT_CODEC` when `codec` is
 * absent, and with `INVALID_SEGMENT`, `INVALID_CODEC_RESULT`,
 * `NON_INJECTIVE_CODEC`, or `SERIALIZATION_LIMIT_EXCEEDED` when the trie cannot
 * be represented safely.
 */
export function serializeSegmentedTrie<V>(
  trie: SegmentedTrie<V>,
  codec: ElementCodec<V>,
  options?: SerializeSegmentedTrieOptions,
): Uint8Array {
  requireSerializeCodec(codec)
  const captured = captureSegmentedTrie(trie)
  const table = buildNodeTable(captured.entries)
  if (table.rows.length > TRIE_MAX_DECODE_NODES || table.keySegmentCount > TRIE_MAX_DECODE_KEY_SEGMENTS) {
    throw new TrieInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      'Segmented-trie state exceeds the binary node or key-segment limit',
    )
  }

  const stringBytes = mapSerializationError(() => encodeStringTable(table.strings))
  if (stringBytes.byteLength > TRIE_MAX_DECODE_STRING_TABLE_BYTES) {
    throw new TrieInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      'Segmented-trie string data exceeds the binary string-table limit',
    )
  }

  return mapSerializationError(() =>
    serializeEnvelope({
      magic: MAGIC,
      payloadVersion: PAYLOAD_VERSION,
      packageHeader: encodeHeader(
        captured.kind,
        table.parentWidth,
        table.segmentWidth,
        table.rows.length,
        table.values.length,
        table.strings.length,
      ),
      sections: [
        { tag: STRINGS_SECTION, bytes: stringBytes },
        { tag: NODES_SECTION, bytes: encodeNodeRows(table.rows, table.parentWidth, table.segmentWidth) },
        { tag: VALUES_SECTION, bytes: encodeInjectiveElements(table.values, codec, { equals: sameValueZero }) },
      ],
      integrity: options?.integrity,
    }),
  )
}

/**
 * Restore a binary segmented trie after validating its complete node graph,
 * resolved keys, codec results, and decode budgets in staging data.
 *
 * A factory override preserves exact entry order across layouts because node
 * rows and terminal values are emitted in depth-first iteration order.
 *
 * @throws {TrieInvalidInputError} With `MISSING_ELEMENT_CODEC` when
 * `options.codec` is absent, which is a caller-contract violation rather than a
 * decode failure.
 * @throws {TrieParseError} For malformed bytes, unsupported versions,
 * noncanonical node or string tables, invalid values, or decode-budget
 * violations.
 */
export function deserializeSegmentedTrie<V>(
  value: unknown,
  options: DeserializeSegmentedTrieOptions<V>,
): SegmentedTrie<V>
export function deserializeSegmentedTrie<V>(
  value: unknown,
  options?: DeserializeSegmentedTrieOptions<V>,
): SegmentedTrie<V> {
  const artifact = decodeArtifact(value)
  const keys = readTerminalKeys(artifact)
  const values = readTerminalValues(artifact, options)
  const entries: SegmentedTrieEntry<V>[] = keys.map((segments, index) => ({ segments, value: values[index] }))
  return rebuildSegmentedTrie(artifact.header.kind, entries, options?.create, true)
}

/** A validated envelope whose header counts and widths are already known to be canonical. */
interface DecodedArtifact {
  readonly header: DecodedHeader
  readonly sections: readonly { readonly tag: number; readonly bytes: Uint8Array }[]
}

function decodeArtifact(value: unknown): DecodedArtifact {
  if (!(value instanceof Uint8Array)) {
    if ((jsonProjectionSchema ??= jsonProjectionSchemaOf()).safeParse(value).success) {
      throw new TrieParseError(
        'WRONG_FORMAT',
        'deserializeSegmentedTrie accepts binary artifacts; use deserializeSegmentedTrieJson for object projections',
      )
    }
    throw new TrieParseError('INVALID_SHAPE', 'Segmented-trie binary input must be a Uint8Array')
  }

  const envelope = deserializeEnvelope(value, MAGIC, wireFailures, {
    retainSection: (tag) => tag === STRINGS_SECTION || tag === NODES_SECTION || tag === VALUES_SECTION,
  })
  if (envelope.payloadVersion !== PAYLOAD_VERSION) {
    throw wireFailures['unsupported-payload-version'](
      `Unsupported segmented-trie binary payload version: ${envelope.payloadVersion}`,
    )
  }
  const header = decodeHeader(envelope.packageHeader)
  assertDecodeBudget(header.nodeCount, TRIE_MAX_DECODE_NODES, wireFailures)
  if (header.nodeCount === 0 || header.entryCount > header.nodeCount || header.stringCount > header.nodeCount - 1) {
    throw new TrieParseError('INVALID_PACKAGE_HEADER', 'Segmented-trie binary counts are invalid')
  }
  if (
    header.parentWidth !== chooseTableWidth(Math.max(0, header.nodeCount - 1)) ||
    header.segmentWidth !== chooseTableWidth(Math.max(0, header.stringCount - 1))
  ) {
    throw new TrieParseError('INVALID_PACKAGE_HEADER', 'Segmented-trie binary integer widths are not canonical')
  }
  return { header, sections: envelope.sections }
}

/** Stage the string and node tables, prove the node table canonical, and resolve one key per terminal row. */
function readTerminalKeys(artifact: DecodedArtifact): readonly (readonly string[])[] {
  const { header, sections } = artifact
  const stringsSection = requireSection(
    sections,
    STRINGS_SECTION,
    wireFailures,
    'Segmented-trie binary must carry exactly one strings section',
  )
  assertDecodeBudget(stringsSection.byteLength, TRIE_MAX_DECODE_STRING_TABLE_BYTES, wireFailures)
  const nodeRows = decodeNodeRows(
    requireSection(sections, NODES_SECTION, wireFailures, 'Segmented-trie binary must carry exactly one nodes section'),
    header.nodeCount,
    header.entryCount,
    header.parentWidth,
    header.segmentWidth,
  )
  const strings = decodeStringTable(stringsSection, wireFailures, header.stringCount)
  assertCanonicalNodeTable(nodeRows, strings)
  return resolveTerminalKeys(nodeRows, strings)
}

function readTerminalValues<V>(
  artifact: DecodedArtifact,
  options: DeserializeSegmentedTrieOptions<V> | undefined,
): V[] {
  const codec = requireDecodeCodec(options?.codec)
  return decodeElements(
    requireSection(
      artifact.sections,
      VALUES_SECTION,
      wireFailures,
      'Segmented-trie binary must carry exactly one values section',
    ),
    artifact.header.entryCount,
    codec,
    wireFailures,
    options?.isValue,
  )
}

interface CaptureNode<V> {
  readonly children: Map<string, CaptureNode<V>>
  readonly segmentIndex: number
  hasValue: boolean
  value: V | undefined
}

interface NodeRow {
  readonly parent: number
  readonly segment: number
  readonly hasValue: boolean
}

interface EncodedNodeTable<V> {
  readonly strings: readonly string[]
  readonly rows: readonly NodeRow[]
  readonly values: readonly V[]
  readonly keySegmentCount: number
  readonly parentWidth: TableWidth
  readonly segmentWidth: TableWidth
}

function buildNodeTable<V>(entries: readonly SegmentedTrieEntry<V>[]): EncodedNodeTable<V> {
  const root: CaptureNode<V> = {
    children: new Map(),
    segmentIndex: ROOT_SENTINEL,
    hasValue: false,
    value: undefined,
  }
  const strings: string[] = []
  const stringIndices = new Map<string, number>()
  let keySegmentCount = 0

  for (const entry of entries) {
    let node = root
    keySegmentCount += entry.segments.length
    for (const segment of entry.segments) {
      let segmentIndex = stringIndices.get(segment)
      if (segmentIndex === undefined) {
        segmentIndex = strings.length
        stringIndices.set(segment, segmentIndex)
        strings.push(segment)
      }
      let child = node.children.get(segment)
      if (child === undefined) {
        child = { children: new Map(), segmentIndex, hasValue: false, value: undefined }
        node.children.set(segment, child)
      }
      node = child
    }
    node.hasValue = true
    node.value = entry.value
  }

  const rows: NodeRow[] = []
  const values: V[] = []
  const pending: { readonly node: CaptureNode<V>; readonly parent: number; readonly segment: number }[] = [
    { node: root, parent: ROOT_SENTINEL, segment: ROOT_SENTINEL },
  ]
  while (pending.length > 0) {
    const current = pending.pop() as (typeof pending)[number]
    const index = rows.length
    rows.push({ parent: current.parent, segment: current.segment, hasValue: current.node.hasValue })
    if (current.node.hasValue) {
      values.push(current.node.value as V)
    }

    const children = Array.from(current.node.children.entries())
    for (let childIndex = children.length - 1; childIndex >= 0; childIndex -= 1) {
      const child = children[childIndex][1]
      pending.push({ node: child, parent: index, segment: child.segmentIndex })
    }
  }
  return {
    strings,
    rows,
    values,
    keySegmentCount,
    parentWidth: chooseTableWidth(Math.max(0, rows.length - 1)),
    segmentWidth: chooseTableWidth(Math.max(0, strings.length - 1)),
  }
}

function encodeNodeRows(rows: readonly NodeRow[], parentWidth: TableWidth, segmentWidth: TableWidth): Uint8Array {
  const rowBytes = parentWidth + segmentWidth + 1
  const bytes = new Uint8Array(rows.length * rowBytes)
  const view = new DataView(bytes.buffer)
  for (let index = 0; index < rows.length; index += 1) {
    const offset = index * rowBytes
    writeUnsigned(view, offset, parentWidth, index === 0 ? integerWidthMaximum(parentWidth) : rows[index].parent)
    writeUnsigned(
      view,
      offset + parentWidth,
      segmentWidth,
      index === 0 ? integerWidthMaximum(segmentWidth) : rows[index].segment,
    )
    view.setUint8(offset + parentWidth + segmentWidth, rows[index].hasValue ? 1 : 0)
  }
  return bytes
}

function decodeNodeRows(
  bytes: Uint8Array,
  nodeCount: number,
  entryCount: number,
  parentWidth: TableWidth,
  segmentWidth: TableWidth,
): readonly NodeRow[] {
  const rowBytes = parentWidth + segmentWidth + 1
  if (bytes.byteLength !== nodeCount * rowBytes) {
    throw new TrieParseError('INVALID_SECTION_GEOMETRY', 'Segmented-trie node count does not match its section')
  }
  const rows: NodeRow[] = []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let terminalCount = 0
  for (let index = 0; index < nodeCount; index += 1) {
    const offset = index * rowBytes
    const encodedParent = readUnsigned(view, offset, parentWidth)
    const encodedSegment = readUnsigned(view, offset + parentWidth, segmentWidth)
    const parent = index === 0 ? ROOT_SENTINEL : encodedParent
    const segment = index === 0 ? ROOT_SENTINEL : encodedSegment
    const hasValue = view.getUint8(offset + parentWidth + segmentWidth)
    if (
      (index === 0 &&
        (encodedParent !== integerWidthMaximum(parentWidth) || encodedSegment !== integerWidthMaximum(segmentWidth))) ||
      (index > 0 && parent >= index) ||
      (hasValue !== 0 && hasValue !== 1)
    ) {
      throw new TrieParseError('INVALID_SECTION_GEOMETRY', `Segmented-trie node row ${index} is invalid`)
    }
    if (hasValue === 1) {
      terminalCount += 1
    }
    rows.push({ parent, segment, hasValue: hasValue === 1 })
  }
  if (terminalCount !== entryCount) {
    throw new TrieParseError(
      'INVALID_SECTION_GEOMETRY',
      'Segmented-trie terminal-node count does not match its package header',
    )
  }
  return rows
}

function resolveTerminalKeys(rows: readonly NodeRow[], strings: readonly string[]): readonly (readonly string[])[] {
  const depths = Array.from<number>({ length: rows.length }).fill(0)
  let totalSegments = 0
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index]
    depths[index] = depths[row.parent] + 1
    if (row.hasValue) {
      if (depths[index] > TRIE_MAX_DECODE_KEY_SEGMENTS - totalSegments) {
        throw wireFailures['decode-budget-exceeded']('Segmented-trie resolved keys exceed the decode budget')
      }
      totalSegments += depths[index]
    }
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
  return keys
}

/**
 * Prove one linear pass that these tables are exactly what the canonical
 * encoder emits: rows in depth-first pre-order with children in first-insertion
 * order, distinct segments per parent, string indices in first-appearance
 * order, no valueless leaf, and every string referenced.
 *
 * Depth-first pre-order plus per-parent distinct segments make every terminal
 * path distinct, so duplicate resolved keys cannot survive this pass.
 */
function assertCanonicalNodeTable(rows: readonly NodeRow[], strings: readonly string[]): void {
  if (new Set(strings).size !== strings.length) {
    throw new TrieParseError('INVALID_SECTION_GEOMETRY', 'Segmented-trie string table repeats a segment')
  }
  const stackRow: number[] = [0]
  const stackChildCount: number[] = [0]
  const stackFirstSegment: number[] = [0]
  const stackSegments: (Set<number> | undefined)[] = [undefined]
  let depth = 0
  let distinctSegments = 0

  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index]
    while (depth >= 0 && stackRow[depth] !== row.parent) {
      closeCanonicalFrame(rows, stackRow[depth], stackChildCount[depth], depth)
      depth -= 1
    }
    if (depth < 0) {
      throw noncanonicalNodeTable(index)
    }
    if (stackChildCount[depth] === 0) {
      stackFirstSegment[depth] = row.segment
    } else {
      const segments = stackSegments[depth]
      if (segments === undefined) {
        if (stackFirstSegment[depth] === row.segment) {
          throw noncanonicalNodeTable(index)
        }
        stackSegments[depth] = new Set([stackFirstSegment[depth], row.segment])
      } else {
        if (segments.has(row.segment)) {
          throw noncanonicalNodeTable(index)
        }
        segments.add(row.segment)
      }
    }
    stackChildCount[depth] += 1
    if (row.segment > distinctSegments) {
      throw noncanonicalNodeTable(index)
    }
    if (row.segment === distinctSegments) {
      distinctSegments += 1
    }

    depth += 1
    stackRow[depth] = index
    stackChildCount[depth] = 0
    stackFirstSegment[depth] = 0
    stackSegments[depth] = undefined
  }

  while (depth > 0) {
    closeCanonicalFrame(rows, stackRow[depth], stackChildCount[depth], depth)
    depth -= 1
  }
  if (distinctSegments !== strings.length) {
    throw new TrieParseError('INVALID_SECTION_GEOMETRY', 'Segmented-trie string table carries an unreferenced segment')
  }
}

function closeCanonicalFrame(rows: readonly NodeRow[], index: number, childCount: number, depth: number): void {
  if (depth > 0 && childCount === 0 && !rows[index].hasValue) {
    throw noncanonicalNodeTable(index)
  }
}

function noncanonicalNodeTable(index: number): TrieParseError {
  return new TrieParseError(
    'INVALID_SECTION_GEOMETRY',
    `Segmented-trie node row ${index} is not in canonical depth-first order`,
  )
}

interface DecodedHeader {
  readonly kind: SegmentedTrieKind
  readonly parentWidth: TableWidth
  readonly segmentWidth: TableWidth
  readonly nodeCount: number
  readonly entryCount: number
  readonly stringCount: number
}

function encodeHeader(
  kind: SegmentedTrieKind,
  parentWidth: TableWidth,
  segmentWidth: TableWidth,
  nodeCount: number,
  entryCount: number,
  stringCount: number,
): Uint8Array {
  const bytes = new Uint8Array(HEADER_BYTES)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, kindTag(kind))
  view.setUint8(1, parentWidth)
  view.setUint8(2, segmentWidth)
  view.setUint32(4, nodeCount, true)
  view.setUint32(8, entryCount, true)
  view.setUint32(12, stringCount, true)
  writeSemver(view, 16, TRIE_PACKAGE_VERSION)
  return bytes
}

function decodeHeader(bytes: Uint8Array): DecodedHeader {
  if (bytes.byteLength !== HEADER_BYTES) {
    throw new TrieParseError('INVALID_PACKAGE_HEADER', 'Segmented-trie binary package header length is invalid')
  }
  for (const index of [3, 22, 23]) {
    if (bytes[index] !== 0) {
      throw new TrieParseError('INVALID_PACKAGE_HEADER', 'Segmented-trie binary reserved header bytes must be zero')
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const kind = kindFromTag(view.getUint8(0))
  const parentWidth = view.getUint8(1)
  const segmentWidth = view.getUint8(2)
  if (kind === undefined || !isTableWidth(parentWidth) || !isTableWidth(segmentWidth)) {
    throw new TrieParseError('INVALID_PACKAGE_HEADER', 'Segmented-trie binary kind or integer width is invalid')
  }
  return {
    kind,
    parentWidth,
    segmentWidth,
    nodeCount: view.getUint32(4, true),
    entryCount: view.getUint32(8, true),
    stringCount: view.getUint32(12, true),
  }
}

function isTableWidth(value: number): value is TableWidth {
  return value === 1 || value === 2 || value === 4
}

function chooseTableWidth(maximum: number): TableWidth {
  const width = chooseIntegerWidth(maximum)
  if (width === 8) {
    throw new TrieInvalidInputError(
      'SERIALIZATION_LIMIT_EXCEEDED',
      'Segmented-trie table indices exceed the binary serialization limit',
    )
  }
  return width
}

/**
 * Wire rejects a caller contract for four reasons, and each one has a home in
 * this package's closed invalid-input list. `INVALID_STRING` maps to
 * `INVALID_SEGMENT` rather than to the limit code the siblings use: a segment
 * that cannot be encoded is a malformed key, not an oversized artifact.
 *
 * Declaring the translation as a record rather than a switch is what makes it
 * exhaustive under the type checker: removing a code from
 * `TRIE_INVALID_INPUT_ERROR_CODES` fails here.
 */
const serializationCodes: WireSerializationCodeMap<TrieInvalidInputErrorCode> = {
  INVALID_ARGUMENT: 'SERIALIZATION_LIMIT_EXCEEDED',
  INVALID_STRING: 'INVALID_SEGMENT',
  INVALID_CODEC_RESULT: 'INVALID_CODEC_RESULT',
  NON_INJECTIVE_CODEC: 'NON_INJECTIVE_CODEC',
}

function mapSerializationError<T>(write: () => T): T {
  return mapWireSerializationError(
    serializationCodes,
    (code, detail) => new TrieInvalidInputError(code, detail),
    'segmented-trie artifact',
    write,
  )
}

function requireSerializeCodec<V>(codec: ElementCodec<V> | undefined): asserts codec is ElementCodec<V> {
  if (!isElementCodec(codec)) {
    throw new TrieInvalidInputError(
      'MISSING_ELEMENT_CODEC',
      'Binary segmented-trie serialization requires a value codec',
    )
  }
}

function requireDecodeCodec<V>(codec: ElementCodec<V> | undefined): ElementCodec<V> {
  if (!isElementCodec(codec)) {
    throw new TrieInvalidInputError(
      'MISSING_ELEMENT_CODEC',
      'Binary segmented-trie deserialization requires the matching value codec',
    )
  }
  return codec
}

function sameValueZero<V>(left: V, right: V): boolean {
  return left === right || (left !== left && right !== right)
}

function kindTag(kind: SegmentedTrieKind): number {
  return kind === 'uncompressed' ? 1 : 2
}

function kindFromTag(tag: number): SegmentedTrieKind | undefined {
  if (tag === 1) {
    return 'uncompressed'
  }
  if (tag === 2) {
    return 'compressed'
  }
  return undefined
}

function jsonProjectionSchemaOf() {
  return z.looseObject({ schemaVersion: z.unknown() })
}

let jsonProjectionSchema: ReturnType<typeof jsonProjectionSchemaOf> | undefined

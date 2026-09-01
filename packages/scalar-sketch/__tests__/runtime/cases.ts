import {
  serializeScalarSketchJson,
  deserializeScalarSketch,
  deserializeScalarSketchJson,
  SCALAR_SKETCH_PACKAGE_VERSION,
  SCALAR_SKETCH_WIRE_VERSION,
  serializeScalarSketch,
} from '@knotkit/scalar-sketch'
import type { ScalarSketch, ScalarSketchJson, SketchKind } from '@knotkit/scalar-sketch'
import compatibilityMatrix from '../fixtures/v1/compatibility-matrix.json'
import releasedV1VectorsJson from '../fixtures/v1/sketch-vectors.json'
import reviewedV2VectorsJson from '../fixtures/v2/sketch-vectors.json'
import { persistenceFactoryCases } from '../unit/helpers/factories'
import expectedJson from './expected.json'

export type RuntimeName = 'bun' | 'webview'

export interface RuntimeCase {
  readonly name: string
  readonly run: (runtime: RuntimeName) => void
}

export interface RuntimeExpected {
  readonly status: 'reviewed-envelope-v2'
  readonly producerVersion: '0.1.0'
  readonly payloadVersion: 2
  readonly logicalJsonVersion: 1
  readonly floatingEstimateTolerance: number
  readonly candidates: readonly {
    readonly name: string
    readonly emptyBinaryHex: string
    readonly continuedBinaryHex: string
  }[]
  readonly boundaries: readonly {
    readonly name: string
    readonly zeroSeedBinaryHex: string
    readonly maximumSeedBinaryHex: string
  }[]
}

interface CandidateVector {
  readonly name: string
  readonly binaryHex: string
  readonly json: unknown
  readonly queryExpectation: unknown
}

interface CandidateFixture {
  readonly status: string
  readonly producerVersion: string
  readonly payloadVersion?: number
  readonly vectors: readonly CandidateVector[]
}

const MAX_UINT64 = 0xffff_ffff_ffff_ffffn
const releasedV1Vectors = releasedV1VectorsJson as unknown as CandidateFixture
const reviewedV2Vectors = reviewedV2VectorsJson as unknown as CandidateFixture
const expected = expectedJson as RuntimeExpected

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16))
}

function fail(runtime: RuntimeName, caseName: string, detail: string): never {
  throw new Error(`[${runtime}] ${caseName}: ${detail}`)
}

function assertCondition(runtime: RuntimeName, caseName: string, condition: boolean, detail: string): void {
  if (!condition) fail(runtime, caseName, detail)
}

function assertJson(runtime: RuntimeName, caseName: string, actual: unknown, wanted: unknown, detail: string): void {
  assertCondition(runtime, caseName, JSON.stringify(actual) === JSON.stringify(wanted), detail)
}

/** Compare canonical bytes while retaining the adapter and case in failure output. */
export function assertBinaryHex(runtime: RuntimeName, caseName: string, actual: Uint8Array, wantedHex: string): void {
  const actualHex = toHex(actual)
  if (actualHex !== wantedHex) {
    fail(runtime, caseName, `canonical binary mismatch: expected ${wantedHex}, received ${actualHex}`)
  }
}

function normalizeObservation(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString()
  if (Array.isArray(value)) return value.map((item) => normalizeObservation(item))
  return value
}

function assertObservation(
  runtime: RuntimeName,
  caseName: string,
  kind: SketchKind,
  actual: unknown,
  wanted: unknown,
): void {
  if (kind === 'hyperloglog' && typeof actual === 'number' && typeof wanted === 'number') {
    assertCondition(
      runtime,
      caseName,
      Number.isFinite(actual) && Math.abs(actual - wanted) <= expected.floatingEstimateTolerance,
      `floating estimate differs by more than ${expected.floatingEstimateTolerance}: expected ${wanted}, received ${actual}`,
    )
    return
  }
  assertJson(
    runtime,
    caseName,
    normalizeObservation(actual),
    normalizeObservation(wanted),
    'query observation mismatch',
  )
}

function assertSketchIdentity(
  runtime: RuntimeName,
  caseName: string,
  sketch: ScalarSketch,
  kind: SketchKind,
  scalarKind: ScalarSketch['scalarKind'],
): void {
  assertCondition(runtime, caseName, sketch.kind === kind, `expected ${kind} discriminant, received ${sketch.kind}`)
  assertCondition(
    runtime,
    caseName,
    sketch.scalarKind === scalarKind,
    `expected ${scalarKind} scalar discriminant, received ${sketch.scalarKind}`,
  )
}

function expectedCandidate(name: string): RuntimeExpected['candidates'][number] {
  const value = expected.candidates.find((candidate) => candidate.name === name)
  if (value === undefined) throw new Error(`Missing frozen runtime candidate ${name}`)
  return value
}

function expectedBoundary(name: string): RuntimeExpected['boundaries'][number] {
  const value = expected.boundaries.find((candidate) => candidate.name === name)
  if (value === undefined) throw new Error(`Missing frozen runtime boundary ${name}`)
  return value
}

function candidateVector(name: string): CandidateVector {
  const value = reviewedV2Vectors.vectors.find((candidate) => candidate.name.startsWith(`${name}/`))
  if (value === undefined) throw new Error(`Missing scalar-sketch v2 candidate ${name}`)
  return value
}

function runCandidateCase(
  runtime: RuntimeName,
  factoryCase: (typeof persistenceFactoryCases)[number],
  vector: CandidateVector,
): void {
  const caseName = `candidate/${factoryCase.name}`
  const frozen = expectedCandidate(factoryCase.name)
  const control = factoryCase.create()
  assertSketchIdentity(runtime, caseName, control, factoryCase.kind, factoryCase.scalarKind)
  assertBinaryHex(runtime, caseName, serializeScalarSketch(control), frozen.emptyBinaryHex)
  const emptyJson = serializeScalarSketchJson(control)
  assertJson(
    runtime,
    caseName,
    serializeScalarSketchJson(deserializeScalarSketchJson(emptyJson)),
    emptyJson,
    'empty JSON state did not round-trip exactly',
  )

  factoryCase.populate(control)
  const populatedBytes = serializeScalarSketch(control)
  const populatedJson = serializeScalarSketchJson(control)
  assertBinaryHex(runtime, caseName, populatedBytes, vector.binaryHex)
  assertJson(runtime, caseName, populatedJson, vector.json, 'candidate JSON identity or typed state mismatch')
  assertObservation(runtime, caseName, factoryCase.kind, factoryCase.observe(control), vector.queryExpectation)

  const fromBinary = deserializeScalarSketch(fromHex(vector.binaryHex))
  const fromJson = deserializeScalarSketchJson(vector.json)
  for (const restored of [fromBinary, fromJson]) {
    assertSketchIdentity(runtime, caseName, restored, factoryCase.kind, factoryCase.scalarKind)
    assertBinaryHex(runtime, caseName, serializeScalarSketch(restored), vector.binaryHex)
    assertJson(
      runtime,
      caseName,
      serializeScalarSketchJson(restored),
      vector.json,
      'restored JSON identity or typed state mismatch',
    )
  }

  factoryCase.continueTrace(control)
  factoryCase.continueTrace(fromBinary)
  factoryCase.continueTrace(fromJson)
  const continuedBytes = serializeScalarSketch(control)
  assertBinaryHex(runtime, caseName, continuedBytes, frozen.continuedBinaryHex)
  for (const restored of [fromBinary, fromJson]) {
    assertBinaryHex(runtime, caseName, serializeScalarSketch(restored), frozen.continuedBinaryHex)
    assertJson(
      runtime,
      caseName,
      serializeScalarSketchJson(restored),
      serializeScalarSketchJson(control),
      'continued restored state differs from uninterrupted execution',
    )
    assertObservation(runtime, caseName, factoryCase.kind, factoryCase.observe(restored), factoryCase.observe(control))
  }
}

function mutableJson(value: ScalarSketchJson): {
  readonly hash: { seed: string }
} {
  return value as unknown as { readonly hash: { seed: string } }
}

function updateBoundaryValues(sketch: ScalarSketch): void {
  const updater = sketch as unknown as { readonly update: (value: unknown) => void }
  switch (sketch.scalarKind) {
    case 'string':
      for (const value of ['', 'IñtërNâtiônàlizætiøn漢字🙂', '\ud800', '\udfff']) updater.update(value)
      break
    case 'bytes':
      for (const value of [new Uint8Array(), Uint8Array.of(0), Uint8Array.of(255), Uint8Array.of(0, 127, 255)]) {
        updater.update(value)
      }
      break
    case 'uint32':
      updater.update(0)
      updater.update(0xffff_ffff)
      break
    case 'uint64':
      updater.update(0n)
      updater.update(0xffff_ffffn)
      updater.update(MAX_UINT64)
      break
  }
}

function createBoundarySketch(factoryCase: (typeof persistenceFactoryCases)[number], seed: bigint): ScalarSketch {
  const json = structuredClone(serializeScalarSketchJson(factoryCase.create()))
  mutableJson(json).hash.seed = seed.toString()
  const sketch = deserializeScalarSketchJson(json)
  updateBoundaryValues(sketch)
  return sketch
}

function runBoundaryCase(runtime: RuntimeName, factoryCase: (typeof persistenceFactoryCases)[number]): void {
  const caseName = `boundary/${factoryCase.name}`
  const frozen = expectedBoundary(factoryCase.name)
  for (const [seed, wantedHex] of [
    [0n, frozen.zeroSeedBinaryHex],
    [MAX_UINT64, frozen.maximumSeedBinaryHex],
  ] as const) {
    const sketch = createBoundarySketch(factoryCase, seed)
    assertSketchIdentity(runtime, caseName, sketch, factoryCase.kind, factoryCase.scalarKind)
    const bytes = serializeScalarSketch(sketch)
    assertBinaryHex(runtime, caseName, bytes, wantedHex)
    assertJson(
      runtime,
      caseName,
      serializeScalarSketchJson(deserializeScalarSketch(bytes)),
      serializeScalarSketchJson(sketch),
      `seed ${seed} typed state did not round-trip exactly`,
    )
  }
}

function runDiagnosticCase(runtime: RuntimeName): void {
  const factoryCase = persistenceFactoryCases[0]
  const vector = candidateVector(factoryCase.name)
  const caseName = `diagnostic/${factoryCase.name}`
  const actual = fromHex(vector.binaryHex)
  const altered = `${vector.binaryHex.slice(0, -2)}${vector.binaryHex.endsWith('00') ? '01' : '00'}`
  try {
    assertBinaryHex(runtime, caseName, actual, altered)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    assertCondition(
      runtime,
      caseName,
      message.includes(`[${runtime}] ${caseName}: canonical binary mismatch`),
      'altered-byte diagnostic omitted its runtime or case name',
    )
    return
  }
  fail(runtime, caseName, 'altered expected byte was silently accepted')
}

function runReviewedManifestCase(runtime: RuntimeName): void {
  const caseName = 'manifest/reviewed-envelope-v2'
  const factoryNames = persistenceFactoryCases.map(({ name }) => name)
  assertCondition(runtime, caseName, expected.status === 'reviewed-envelope-v2', 'runtime baseline is not reviewed v2')
  assertCondition(
    runtime,
    caseName,
    reviewedV2Vectors.status === expected.status,
    'candidate vectors are not reviewed v2',
  )
  assertCondition(
    runtime,
    caseName,
    releasedV1Vectors.status === compatibilityMatrix.status,
    'released-v1 compatibility inputs are not frozen',
  )
  assertCondition(
    runtime,
    caseName,
    expected.producerVersion === SCALAR_SKETCH_PACKAGE_VERSION,
    'runtime producer version does not match the package version',
  )
  assertCondition(
    runtime,
    caseName,
    expected.payloadVersion === SCALAR_SKETCH_WIRE_VERSION,
    'runtime payload version does not match the package payload version',
  )
  assertCondition(runtime, caseName, expected.logicalJsonVersion === 1, 'logical JSON version changed unexpectedly')
  assertJson(
    runtime,
    caseName,
    expected.candidates.map(({ name }) => name),
    factoryNames,
    'frozen candidate inventory differs from the 16 public factories',
  )
  assertJson(
    runtime,
    caseName,
    expected.boundaries.map(({ name }) => name),
    factoryNames,
    'frozen boundary inventory differs from the 16 public factories',
  )
  assertCondition(runtime, caseName, reviewedV2Vectors.vectors.length === 16, 'v2 fixture must contain 16 vectors')
  assertCondition(runtime, caseName, releasedV1Vectors.vectors.length === 16, 'v1 fixture must contain 16 vectors')
}

function runReleasedV1RejectionCase(runtime: RuntimeName, vector: CandidateVector): void {
  const caseName = `released-v1-rejection/${vector.name}`
  for (const bytes of [fromHex(vector.binaryHex), reconcileV2Length(fromHex(vector.binaryHex))]) {
    try {
      deserializeScalarSketch(bytes)
    } catch (error) {
      const failure = error as { readonly packageName?: unknown; readonly code?: unknown }
      assertCondition(
        runtime,
        caseName,
        failure.packageName === '@knotkit/scalar-sketch' && failure.code === 'INVALID_MAGIC',
        `expected scalar-sketch INVALID_MAGIC, received ${String(failure.code)}`,
      )
      continue
    }
    fail(runtime, caseName, 'released-v1 binary was accepted')
  }
}

function reconcileV2Length(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength >= 16) new DataView(bytes.buffer).setUint32(12, bytes.byteLength - 16, true)
  return bytes
}

/** Capture candidate outputs for deliberate review when establishing a new wire baseline. */
export function captureRuntimeExpected(): RuntimeExpected {
  return {
    status: 'reviewed-envelope-v2',
    producerVersion: '0.1.0',
    payloadVersion: 2,
    logicalJsonVersion: 1,
    floatingEstimateTolerance: 1e-12,
    candidates: persistenceFactoryCases.map((factoryCase) => {
      const empty = factoryCase.create()
      const populated = factoryCase.create()
      factoryCase.populate(populated)
      factoryCase.continueTrace(populated)
      return {
        name: factoryCase.name,
        emptyBinaryHex: toHex(serializeScalarSketch(empty)),
        continuedBinaryHex: toHex(serializeScalarSketch(populated)),
      }
    }),
    boundaries: persistenceFactoryCases.map((factoryCase) => ({
      name: factoryCase.name,
      zeroSeedBinaryHex: toHex(serializeScalarSketch(createBoundarySketch(factoryCase, 0n))),
      maximumSeedBinaryHex: toHex(serializeScalarSketch(createBoundarySketch(factoryCase, MAX_UINT64))),
    })),
  }
}

const candidateCases: readonly RuntimeCase[] = persistenceFactoryCases.map((factoryCase) => {
  const vector = candidateVector(factoryCase.name)
  return {
    name: `candidate/${factoryCase.name}`,
    run: (runtime) => runCandidateCase(runtime, factoryCase, vector),
  }
})

const boundaryCases: readonly RuntimeCase[] = persistenceFactoryCases.map((factoryCase) => ({
  name: `boundary/${factoryCase.name}`,
  run: (runtime) => runBoundaryCase(runtime, factoryCase),
}))

const releasedV1RejectionCases: readonly RuntimeCase[] = releasedV1Vectors.vectors.map((vector) => ({
  name: `released-v1-rejection/${vector.name}`,
  run: (runtime) => runReleasedV1RejectionCase(runtime, vector),
}))

/** Pure runtime-neutral cases consumed unchanged by Bun and Bun.WebView. */
export const runtimeCases: readonly RuntimeCase[] = [
  { name: 'manifest/reviewed-envelope-v2', run: runReviewedManifestCase },
  ...releasedV1RejectionCases,
  ...candidateCases,
  ...boundaryCases,
  { name: 'diagnostic/altered-expected-byte', run: runDiagnosticCase },
]

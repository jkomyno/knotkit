import {
  projectScalarSketchJson,
  restoreScalarSketchBinary,
  restoreScalarSketchJson,
  SCALAR_SKETCH_PACKAGE_VERSION,
  SCALAR_SKETCH_WIRE_VERSION,
  serializeScalarSketchBinary,
} from '@knotkit/scalar-sketch'
import type { ScalarSketch, ScalarSketchJsonProjection, SketchKind } from '@knotkit/scalar-sketch'
import compatibilityMatrix from '../fixtures/v1/compatibility-matrix.json'
import sketchVectorsJson from '../fixtures/v1/sketch-vectors.json'
import { persistenceFactoryCases } from '../unit/helpers/factories'
import expectedJson from './expected.json'

export type RuntimeName = 'node' | 'chromium' | 'bun'

export interface RuntimeCase {
  readonly name: string
  readonly run: (runtime: RuntimeName) => void
}

export interface RuntimeExpected {
  readonly status: 'immutable-released-v1'
  readonly producerVersion: '0.1.0'
  readonly wireVersion: 1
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
  readonly wireVersion: number
  readonly vectors: readonly CandidateVector[]
}

const MAX_UINT64 = 0xffff_ffff_ffff_ffffn
const sketchVectors = sketchVectorsJson as CandidateFixture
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
  const value = sketchVectors.vectors.find((candidate) => candidate.name.startsWith(`${name}/`))
  if (value === undefined) throw new Error(`Missing scalar-sketch v1 candidate ${name}`)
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
  assertBinaryHex(runtime, caseName, serializeScalarSketchBinary(control), frozen.emptyBinaryHex)
  const emptyJson = projectScalarSketchJson(control)
  assertJson(
    runtime,
    caseName,
    projectScalarSketchJson(restoreScalarSketchJson(emptyJson)),
    emptyJson,
    'empty JSON state did not round-trip exactly',
  )

  factoryCase.populate(control)
  const populatedBytes = serializeScalarSketchBinary(control)
  const populatedJson = projectScalarSketchJson(control)
  assertBinaryHex(runtime, caseName, populatedBytes, vector.binaryHex)
  assertJson(runtime, caseName, populatedJson, vector.json, 'candidate JSON identity or typed state mismatch')
  assertObservation(runtime, caseName, factoryCase.kind, factoryCase.observe(control), vector.queryExpectation)

  const fromBinary = restoreScalarSketchBinary(fromHex(vector.binaryHex))
  const fromJson = restoreScalarSketchJson(vector.json)
  for (const restored of [fromBinary, fromJson]) {
    assertSketchIdentity(runtime, caseName, restored, factoryCase.kind, factoryCase.scalarKind)
    assertBinaryHex(runtime, caseName, serializeScalarSketchBinary(restored), vector.binaryHex)
    assertJson(
      runtime,
      caseName,
      projectScalarSketchJson(restored),
      vector.json,
      'restored JSON identity or typed state mismatch',
    )
  }

  factoryCase.continueTrace(control)
  factoryCase.continueTrace(fromBinary)
  factoryCase.continueTrace(fromJson)
  const continuedBytes = serializeScalarSketchBinary(control)
  assertBinaryHex(runtime, caseName, continuedBytes, frozen.continuedBinaryHex)
  for (const restored of [fromBinary, fromJson]) {
    assertBinaryHex(runtime, caseName, serializeScalarSketchBinary(restored), frozen.continuedBinaryHex)
    assertJson(
      runtime,
      caseName,
      projectScalarSketchJson(restored),
      projectScalarSketchJson(control),
      'continued restored state differs from uninterrupted execution',
    )
    assertObservation(runtime, caseName, factoryCase.kind, factoryCase.observe(restored), factoryCase.observe(control))
  }
}

function mutableProjection(value: ScalarSketchJsonProjection): {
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
  const projection = structuredClone(projectScalarSketchJson(factoryCase.create()))
  mutableProjection(projection).hash.seed = seed.toString()
  const sketch = restoreScalarSketchJson(projection)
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
    const bytes = serializeScalarSketchBinary(sketch)
    assertBinaryHex(runtime, caseName, bytes, wantedHex)
    assertJson(
      runtime,
      caseName,
      projectScalarSketchJson(restoreScalarSketchBinary(bytes)),
      projectScalarSketchJson(sketch),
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

function runFrozenManifestCase(runtime: RuntimeName): void {
  const caseName = 'manifest/immutable-released-v1'
  const factoryNames = persistenceFactoryCases.map(({ name }) => name)
  assertCondition(runtime, caseName, expected.status === 'immutable-released-v1', 'runtime baseline is not frozen')
  assertCondition(runtime, caseName, sketchVectors.status === expected.status, 'candidate vectors are not frozen')
  assertCondition(
    runtime,
    caseName,
    compatibilityMatrix.status === expected.status,
    'compatibility matrix is not frozen',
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
    expected.wireVersion === SCALAR_SKETCH_WIRE_VERSION,
    'runtime wire version does not match the package wire version',
  )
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
  assertCondition(runtime, caseName, sketchVectors.vectors.length === 16, 'candidate fixture must contain 16 vectors')
}

/** Capture candidate outputs for deliberate review when establishing a new wire baseline. */
export function captureRuntimeExpected(): RuntimeExpected {
  return {
    status: 'immutable-released-v1',
    producerVersion: '0.1.0',
    wireVersion: 1,
    floatingEstimateTolerance: 1e-12,
    candidates: persistenceFactoryCases.map((factoryCase) => {
      const empty = factoryCase.create()
      const populated = factoryCase.create()
      factoryCase.populate(populated)
      factoryCase.continueTrace(populated)
      return {
        name: factoryCase.name,
        emptyBinaryHex: toHex(serializeScalarSketchBinary(empty)),
        continuedBinaryHex: toHex(serializeScalarSketchBinary(populated)),
      }
    }),
    boundaries: persistenceFactoryCases.map((factoryCase) => ({
      name: factoryCase.name,
      zeroSeedBinaryHex: toHex(serializeScalarSketchBinary(createBoundarySketch(factoryCase, 0n))),
      maximumSeedBinaryHex: toHex(serializeScalarSketchBinary(createBoundarySketch(factoryCase, MAX_UINT64))),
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

/** Pure runtime-neutral cases consumed unchanged by Node.js, Chromium, and Bun. */
export const runtimeCases: readonly RuntimeCase[] = [
  { name: 'manifest/immutable-released-v1', run: runFrozenManifestCase },
  ...candidateCases,
  ...boundaryCases,
  { name: 'diagnostic/altered-expected-byte', run: runDiagnosticCase },
]

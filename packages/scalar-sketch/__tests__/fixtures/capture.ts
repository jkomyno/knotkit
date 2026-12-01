// Restamp `sketch-vectors.json` with the current producer version after a release bump.
// Run from `packages`: `bun run test:fixtures:capture`. It refuses to write unless every vector still decodes to the
// same logical state, so a change to an encoding still needs a reviewed fixture, not a restamp.
import { deepStrictEqual } from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { SCALAR_SKETCH_WIRE_VERSION } from 'knotkit/scalar-sketch'
import { deserializeScalarSketch, serializeScalarSketch, serializeScalarSketchJson } from 'knotkit/scalar-sketch/wire'
import { KNOTKIT_PACKAGE_VERSION } from 'knotkit/wire'
import { persistenceFactoryCases } from '../unit/helpers/factories'
import reviewed from './sketch-vectors.json'

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16))
}

function jsonSafe(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, nested: unknown) => (typeof nested === 'bigint' ? nested.toString() : nested)),
  )
}

deepStrictEqual(reviewed.wireVersion, SCALAR_SKETCH_WIRE_VERSION, 'the wire version changed: review the vectors')

const vectors = reviewed.vectors.map((vector) => {
  const factoryCase = persistenceFactoryCases.find(
    ({ kind, scalarKind }) =>
      kind === vector.compatibilityIdentity.kind && scalarKind === vector.compatibilityIdentity.scalarKind,
  )

  if (factoryCase === undefined) {
    throw new Error(`${vector.name}: no factory case produces this vector`)
  }

  const sketch = factoryCase.create()

  factoryCase.populate(sketch)

  const binaryHex = toHex(serializeScalarSketch(sketch))
  const json = jsonSafe(serializeScalarSketchJson(sketch)) as typeof vector.json

  deepStrictEqual(
    toHex(serializeScalarSketch(deserializeScalarSketch(fromHex(vector.binaryHex)))),
    binaryHex,
    `${vector.name}: the binary state changed`,
  )
  deepStrictEqual(
    { ...json, producerVersion: vector.json.producerVersion },
    vector.json,
    `${vector.name}: the JSON changed`,
  )
  deepStrictEqual(jsonSafe(factoryCase.observe(sketch)), vector.queryExpectation, `${vector.name}: a query changed`)

  return {
    ...vector,
    compatibilityIdentity: { ...vector.compatibilityIdentity, producerVersion: KNOTKIT_PACKAGE_VERSION },
    binaryHex,
    json,
  }
})

writeFileSync(
  new URL('./sketch-vectors.json', import.meta.url),
  `${JSON.stringify({ ...reviewed, producerVersion: KNOTKIT_PACKAGE_VERSION, vectors }, null, 2)}\n`,
)

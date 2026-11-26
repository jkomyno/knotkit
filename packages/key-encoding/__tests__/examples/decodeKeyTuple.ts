import { decodeKeyTuple, encodeKeyTuple } from 'knotkit/key-encoding'

/** Decoding returns every part with an explicit direction. */
export default function example(): { kind: string; value: number; direction: string | undefined }[] {
  const key = encodeKeyTuple([
    { kind: 'int32', value: -5 },
    { kind: 'float64', value: 0.5, direction: 'descending' },
  ])

  return decodeKeyTuple(key).map((part) => ({
    kind: part.kind,
    value: Number(part.value),
    direction: part.direction,
  }))
}

import { bytesPrefixEnd, compareBytes, encodeKeyTuple } from 'knotkit/key-encoding'

/** A prefix range scan: every key under tenant 7 lies in `[prefix, bytesPrefixEnd(prefix))`. */
export default function example(): { inRange: boolean[]; end: number[] | undefined } {
  const prefix = encodeKeyTuple([{ kind: 'uint32', value: 7 }])
  const end = bytesPrefixEnd(prefix)
  const keys = [6, 7, 8].map((tenant) =>
    encodeKeyTuple([
      { kind: 'uint32', value: tenant },
      { kind: 'string', value: 'order-1' },
    ]),
  )
  const inRange = keys.map((key) => compareBytes(prefix, key) <= 0 && (end === undefined || compareBytes(key, end) < 0))

  return { inRange, end: end === undefined ? undefined : [...end] }
}

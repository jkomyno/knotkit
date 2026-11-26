import { compareBytes, decodeKeyTuple, encodeKeyTuple } from 'knotkit/key-encoding'

/** Versioned rows keyed by (user key ascending, sequence number descending): the newest version of each key sorts first. */
export default function example(): string[] {
  const rows: [string, bigint][] = [
    ['b', 1n],
    ['a', 2n],
    ['a', 7n],
  ]
  const keys = rows.map(([userKey, sequence]) =>
    encodeKeyTuple([
      { kind: 'string', value: userKey },
      { kind: 'uint64', value: sequence, direction: 'descending' },
    ]),
  )

  return keys.toSorted(compareBytes).map((key) => {
    const [userKey, sequence] = decodeKeyTuple(key)

    return `${String(userKey.value)}@${String(sequence.value)}`
  })
}

/** One entry of a hand-built payload, written exactly as given. */
export interface RawEntry {
  readonly shared: number
  readonly suffix: readonly number[]
  readonly value: readonly number[]
}

/** The parts of a hand-built block payload; counts and offsets default to what the entries imply. */
export interface RawPayload {
  readonly entries: readonly RawEntry[]
  /** Indices of the restart entries; defaults to every entry. */
  readonly restartEntries?: readonly number[]
  /** Overrides the computed restart offsets. */
  readonly restartOffsets?: readonly number[]
  readonly restartCount?: number
  readonly entryCount?: number
}

export function varint(value: number): number[] {
  const bytes: number[] = []

  let rest = value

  while (rest >= 0x80) {
    bytes.push((rest & 0x7f) | 0x80)
    rest = Math.floor(rest / 0x80)
  }

  bytes.push(rest)
  return bytes
}

/** Build a block payload independently of the package encoder, so tests can write what it never would. */
export function rawPayload(input: RawPayload): Uint8Array {
  const body: number[] = []
  const offsets: number[] = []

  input.entries.forEach((entry, index) => {
    offsets[index] = body.length
    body.push(...varint(entry.shared), ...varint(entry.suffix.length), ...varint(entry.value.length))
    body.push(...entry.suffix, ...entry.value)
  })
  const restarts =
    input.restartOffsets ??
    (input.restartEntries ?? input.entries.map((_, index) => index)).map((index) => offsets[index])
  const payload = new Uint8Array(body.length + restarts.length * 4 + 8)

  payload.set(body)
  const view = new DataView(payload.buffer)

  restarts.forEach((offset, index) => view.setUint32(body.length + index * 4, offset, true))
  view.setUint32(payload.length - 8, input.restartCount ?? restarts.length, true)
  view.setUint32(payload.length - 4, input.entryCount ?? input.entries.length, true)
  return payload
}

/** A whole-key entry. */
export function whole(key: readonly number[], value: readonly number[] = []): RawEntry {
  return { shared: 0, suffix: key, value }
}

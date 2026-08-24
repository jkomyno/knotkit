const UINT32_RANGE = 0x1_0000_0000

export function sourceFromDraws(draws: readonly number[]): () => number {
  let index = 0

  return () => {
    const draw = draws[index]
    index += 1

    return (draw ?? 0) / UINT32_RANGE
  }
}

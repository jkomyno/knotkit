import spec from '../../fixtures/tiny-prefix.json'

export interface TokenWeights {
  readonly target: readonly bigint[]
  readonly draft: readonly bigint[]
}

export interface PrefixFixture {
  readonly vocabulary: readonly number[]
  readonly continuationLimit: number
  readonly denominator: bigint
  readonly weights: (prefix: readonly number[]) => TokenWeights
  readonly target: (prefix: readonly number[]) => readonly number[]
  readonly draft: (prefix: readonly number[]) => readonly number[]
}

interface Fixture {
  readonly name: string
  readonly load: () => PrefixFixture
}

export function sequenceKey(tokens: readonly number[]): string {
  return tokens.join(',')
}

function row<A>(rows: ReadonlyMap<string, A>, prefix: readonly number[]): A {
  const value = rows.get(sequenceKey(prefix))

  if (value === undefined) {
    throw new Error(`No fixture row for prefix [${prefix.join(', ')}]`)
  }

  return value
}

function load(): PrefixFixture {
  const integerRows = new Map(
    spec.rows.map(({ prefix, target, draft }) => [
      sequenceKey(prefix),
      { target: target.map(BigInt), draft: draft.map(BigInt) },
    ]),
  )
  const numericRows = new Map(
    spec.rows.map(({ prefix, target, draft }) => [
      sequenceKey(prefix),
      {
        target: target.map((weight) => weight / spec.denominator),
        draft: draft.map((weight) => weight / spec.denominator),
      },
    ]),
  )

  return {
    vocabulary: spec.vocabulary,
    continuationLimit: spec.continuationLimit,
    denominator: BigInt(spec.denominator),
    weights: (prefix) => row(integerRows, prefix),
    target: (prefix) => row(numericRows, prefix).target,
    draft: (prefix) => row(numericRows, prefix).draft,
  }
}

export function loadFixtures(): readonly Fixture[] {
  return [{ name: 'tiny-prefix', load }]
}

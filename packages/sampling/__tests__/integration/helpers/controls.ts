import { type RandomSource, uniformInt } from 'knotkit/prng'

function swap(values: number[], first: number, second: number): void {
  const value = values[first]

  values[first] = values[second]
  values[second] = value
}

export function sattolo(random: RandomSource, values: readonly number[]): readonly number[] {
  const result = values.slice()

  for (let index = result.length - 1; index > 0; index -= 1) {
    swap(result, index, uniformInt(random, index))
  }

  return result
}

export function swapWithAnyIndex(random: RandomSource, values: readonly number[]): readonly number[] {
  const result = values.slice()

  for (let index = 0; index < result.length; index += 1) {
    swap(result, index, uniformInt(random, result.length))
  }

  return result
}

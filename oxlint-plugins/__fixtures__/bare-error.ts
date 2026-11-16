// Violates `knotkit/no-bare-error` twice: with `new`, and without it.
export function rejectWithNew(): never {
  throw new TypeError('bare')
}

export function rejectWithoutNew(): never {
  throw Error('bare')
}

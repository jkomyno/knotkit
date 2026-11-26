import { assertString } from './scalar'

/** Encode `input` with WHATWG `TextEncoder` semantics without a full input allocation. */
export function encodeUtf8(input: string, sink: (bytes: Uint8Array, length: number) => void): void {
  assertString(input)

  const scratch = new Uint8Array(4)

  for (let index = 0; index < input.length; index += 1) {
    let codePoint = input.charCodeAt(index)

    if (codePoint >= 0xd800 && codePoint <= 0xdbff) {
      const low = input.charCodeAt(index + 1)

      if (low >= 0xdc00 && low <= 0xdfff) {
        codePoint = 0x1_0000 + ((codePoint - 0xd800) << 10) + (low - 0xdc00)
        index += 1
      } else {
        codePoint = 0xfffd
      }
    } else if (codePoint >= 0xdc00 && codePoint <= 0xdfff) {
      codePoint = 0xfffd
    }

    if (codePoint <= 0x7f) {
      scratch[0] = codePoint
      sink(scratch, 1)
    } else if (codePoint <= 0x7ff) {
      scratch[0] = 0xc0 | (codePoint >> 6)
      scratch[1] = 0x80 | (codePoint & 0x3f)
      sink(scratch, 2)
    } else if (codePoint <= 0xffff) {
      scratch[0] = 0xe0 | (codePoint >> 12)
      scratch[1] = 0x80 | ((codePoint >> 6) & 0x3f)
      scratch[2] = 0x80 | (codePoint & 0x3f)
      sink(scratch, 3)
    } else {
      scratch[0] = 0xf0 | (codePoint >> 18)
      scratch[1] = 0x80 | ((codePoint >> 12) & 0x3f)
      scratch[2] = 0x80 | ((codePoint >> 6) & 0x3f)
      scratch[3] = 0x80 | (codePoint & 0x3f)
      sink(scratch, 4)
    }
  }
}

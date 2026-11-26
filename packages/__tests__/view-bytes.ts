/** A Uint8Array with Node Buffer's slice semantics, usable in browser-compatible tests. */
export class ViewBytes extends Uint8Array<ArrayBuffer> {
  override slice(start?: number, end?: number): Uint8Array<ArrayBuffer> {
    return this.subarray(start, end)
  }
}

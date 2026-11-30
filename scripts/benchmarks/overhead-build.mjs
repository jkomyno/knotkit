/** The collector supplies the construction batch size from the scalar-sketch protocol. */
export const BUILD_INVOCATIONS_PER_SAMPLE = Number(process.env['KNOTKIT_OVERHEAD_BUILD_INVOCATIONS'] ?? 1)

/**
 * Build independent structures and consume each result inside the same timed sample.
 * @param {() => number} build
 * @param {(checksum: number) => void} emit
 */
export function buildBatch(build, emit) {
  return () => {
    let checksum = 0

    for (let index = 0; index < BUILD_INVOCATIONS_PER_SAMPLE; index++) {
      checksum += build()
    }

    emit(checksum)
  }
}

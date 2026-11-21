import { editArtifact } from 'knotkit/testing'
import { KNOTKIT_PACKAGE_VERSION, writeSemver } from 'knotkit/wire'

/** Where the module's header carries the producer version. */
const PRODUCER_VERSION_OFFSET = 16

/**
 * Rewrite a golden fixture's producer version to the current release.
 *
 * The producer version is provenance a release bump rewrites, so a golden comparison against the rewritten fixture
 * keeps every envelope and payload byte exact without failing on the bump. The untouched fixture must still decode,
 * so an artifact written by an older release stays readable.
 */
export function withCurrentProducerVersion(fixture: Uint8Array): Uint8Array {
  return editArtifact(fixture, {
    header: (header) => writeSemver(header, PRODUCER_VERSION_OFFSET, KNOTKIT_PACKAGE_VERSION),
  })
}

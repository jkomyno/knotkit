import manifest from '../../package.json' with { type: 'json' }

/**
 * The `knotkit` release that produced a serialized artifact. Serializers write it as provenance; no decoder
 * accepts or rejects a payload by it, so an artifact outlives the release that wrote it.
 */
export const KNOTKIT_PACKAGE_VERSION: string = manifest.version

/** The package version recorded in persisted scalar-sketch envelopes. Keep this in sync with package.json. */
export const SCALAR_SKETCH_PACKAGE_VERSION = '0.1.0'

/**
 * The scalar-sketch serialization format version. It is the payload version of the binary envelope and the
 * `wireVersion` field of the JSON projection; both decoders reject any other value.
 */
export const SCALAR_SKETCH_WIRE_VERSION = 1

export { serializeFixture, deserializeFixtureJson } from './serialization'
export type { SerializedFixture } from './serialization'
export const FIXTURE_MAX_DECODE_ITEMS = 8
export function deserializeInline(value: unknown): unknown {
  return value
}
export const FIXTURE_PACKAGE_VERSION = '0.0.0'

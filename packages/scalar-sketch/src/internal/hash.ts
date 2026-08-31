import { xxh64 } from '@knotkit/hash'
import type { AnyHashIdentity } from '@knotkit/hash'
import type { ScalarKind } from './compatibility'
import { DEFAULT_HASH_SEED } from './validation'

interface BoundScalarHashBase<Kind extends ScalarKind> {
  readonly scalarKind: Kind
  readonly identity: AnyHashIdentity
}

export interface BoundStringHash extends BoundScalarHashBase<'string'> {
  readonly hashInto: (input: string, out: Uint32Array) => void
}

export interface BoundBytesHash extends BoundScalarHashBase<'bytes'> {
  readonly hashInto: (input: Uint8Array, out: Uint32Array) => void
}

export interface BoundUint32Hash extends BoundScalarHashBase<'uint32'> {
  readonly hashInto: (input: number, out: Uint32Array) => void
}

export interface BoundUint64Hash extends BoundScalarHashBase<'uint64'> {
  readonly hashInto: (input: bigint, out: Uint32Array) => void
}

export type BoundScalarHash = BoundStringHash | BoundBytesHash | BoundUint32Hash | BoundUint64Hash

export function bindScalarHash(scalarKind: 'string', seed?: bigint): BoundStringHash
export function bindScalarHash(scalarKind: 'bytes', seed?: bigint): BoundBytesHash
export function bindScalarHash(scalarKind: 'uint32', seed?: bigint): BoundUint32Hash
export function bindScalarHash(scalarKind: 'uint64', seed?: bigint): BoundUint64Hash
export function bindScalarHash(scalarKind: ScalarKind, seed: bigint = DEFAULT_HASH_SEED): BoundScalarHash {
  const hash = xxh64(seed)
  const identity: AnyHashIdentity = Object.freeze({ kind: hash.kind, version: hash.version, seed: hash.seed })

  switch (scalarKind) {
    case 'string':
      return Object.freeze({ scalarKind, identity, hashInto: hash.stringInto.bind(hash) })
    case 'bytes':
      return Object.freeze({ scalarKind, identity, hashInto: hash.bytesInto.bind(hash) })
    case 'uint32':
      return Object.freeze({ scalarKind, identity, hashInto: hash.uint32Into.bind(hash) })
    case 'uint64':
      return Object.freeze({ scalarKind, identity, hashInto: hash.uint64Into.bind(hash) })
  }
}

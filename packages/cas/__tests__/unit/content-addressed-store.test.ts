import fc from 'fast-check'
import { xxh64 } from '@knotkit/hash'
import { describe, expect, it } from 'vitest'

import { type Artifact, CasInvalidInputError, CasParseError, contentAddressedStore } from 'src'
import { inMemoryBackend } from './helpers/in-memory-backend'

const MAGIC = Uint8Array.of(0x4b, 0x4b, 0x43, 0x53)
const SECTIONS = [
  { tag: 1, bytes: Uint8Array.of(1, 2, 3) },
  { tag: 2, bytes: Uint8Array.of(4, 5) },
]

/** Address as 16 lowercase hex digits of XXH64, the hash this suite injects everywhere. */
const hash = (bytes: Uint8Array): string => {
  const hasher = xxh64()

  return hasher.encodeHex(hasher.bytes(bytes))
}

const artifact: Artifact = {
  payloadVersion: 1,
  packageHeader: Uint8Array.of(7, 7, 7, 7),
  sections: SECTIONS,
}

function storeWith(backend = inMemoryBackend(), injectedHash: (bytes: Uint8Array) => string = hash) {
  return { backend, store: contentAddressedStore({ backend, hash: injectedHash, magic: MAGIC }) }
}

/** A `CasInvalidInputError` assertion that reads the code the store chose. */
async function expectInvalidInput(probe: () => Promise<unknown>, code: string): Promise<void> {
  await expect(probe()).rejects.toBeInstanceOf(CasInvalidInputError)
  await expect(probe()).rejects.toMatchObject({ code })
}

describe('contentAddressedStore', () => {
  it('rejects a family magic that is not four bytes', () => {
    expect(() => contentAddressedStore({ backend: inMemoryBackend(), hash, magic: Uint8Array.of(1) })).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/cas', code: 'INVALID_ARTIFACT' }),
    )
  })
})

describe('addressOf', () => {
  it('is deterministic and independent of section array identity', () => {
    const { store } = storeWith()
    const same: Artifact = { ...artifact, sections: SECTIONS.map((section) => ({ ...section })) }

    expect(store.addressOf(artifact)).toBe(store.addressOf(same))
  })

  it('changes when one section byte changes', () => {
    const { store } = storeWith()
    const changed: Artifact = {
      ...artifact,
      sections: [{ tag: 1, bytes: Uint8Array.of(1, 2, 4) }, SECTIONS[1]],
    }

    expect(store.addressOf(artifact)).not.toBe(store.addressOf(changed))
  })

  it('changes when the payload version or header changes', () => {
    const { store } = storeWith()

    expect(store.addressOf({ ...artifact, payloadVersion: 2 })).not.toBe(store.addressOf(artifact))
    expect(store.addressOf({ ...artifact, packageHeader: Uint8Array.of(7, 7, 7, 8) })).not.toBe(
      store.addressOf(artifact),
    )
  })

  it('rejects an artifact wire cannot frame', () => {
    const { store } = storeWith()

    expect(() => store.addressOf({ ...artifact, packageHeader: new Uint8Array(0x1_0000) })).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/cas', code: 'INVALID_ARTIFACT' }),
    )
  })

  it('rejects a hash that does not return a usable key', () => {
    const { store } = storeWith(inMemoryBackend(), () => 'not a key')

    expect(() => store.addressOf(artifact)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/cas', code: 'INVALID_HASH' }),
    )
  })
})

describe('add', () => {
  it('writes once and returns the address the artifact hashes to', async () => {
    const { backend, store } = storeWith()
    const address = await store.add(artifact)

    expect(address).toBe(store.addressOf(artifact))
    expect(backend.addresses()).toEqual([address])
    expect(backend.setCount()).toBe(1)
  })

  it('does not rewrite an address that is already present', async () => {
    const { backend, store } = storeWith()

    const first = await store.add(artifact)
    const second = await store.add({ ...artifact, sections: SECTIONS.map((section) => ({ ...section })) })

    expect(second).toBe(first)
    expect(backend.addresses()).toEqual([first])
    expect(backend.setCount()).toBe(1)
  })

  it('distinguishes a corrupted address from a colliding hash on the write path', async () => {
    const { backend, store } = storeWith()
    const address = await store.add(artifact)
    const corrupted = Uint8Array.from(await backend.get(address).then((bytes) => bytes ?? new Uint8Array()))
    corrupted[corrupted.length - 1] ^= 0xff
    backend.corrupt(address, corrupted)

    await expect(store.add(artifact)).rejects.toMatchObject({ code: 'ADDRESS_MISMATCH' })
  })

  it('stores identical bytes for an artifact addressed in two different stores', async () => {
    const first = storeWith()
    const second = storeWith()
    const address = await first.store.add(artifact)

    expect(await second.store.add(artifact)).toBe(address)
    expect([...((await first.backend.get(address)) ?? [])]).toEqual([...((await second.backend.get(address)) ?? [])])
  })
})

describe('get', () => {
  it('returns undefined for an address that was never written', async () => {
    const { store } = storeWith()

    await expect(store.get('0123456789abcdef')).resolves.toBeUndefined()
    await expect(store.has('0123456789abcdef')).resolves.toBe(false)
  })

  it('round-trips the envelope the artifact was framed into', async () => {
    const { store } = storeWith()
    const address = await store.add(artifact)
    const envelope = await store.get(address)

    expect(envelope?.payloadVersion).toBe(1)
    expect([...(envelope?.packageHeader ?? [])]).toEqual([7, 7, 7, 7])
    expect(envelope?.sections.map((section) => [section.tag, [...section.bytes]])).toEqual([
      [1, [1, 2, 3]],
      [2, [4, 5]],
    ])
  })

  it('refuses bytes that do not hash to their own address', async () => {
    const { backend, store } = storeWith()
    const address = await store.add(artifact)
    const tampered = Uint8Array.from(await backend.get(address).then((bytes) => bytes ?? new Uint8Array()))
    tampered[tampered.length - 1] ^= 0xff
    backend.corrupt(address, tampered)

    await expect(store.get(address)).rejects.toBeInstanceOf(CasParseError)
    await expect(store.get(address)).rejects.toMatchObject({ packageName: '@knotkit/cas', code: 'ADDRESS_MISMATCH' })
  })

  it('refuses an artifact of another family', async () => {
    const { backend, store } = storeWith()
    const foreign = contentAddressedStore({
      backend,
      hash,
      magic: Uint8Array.of(0x4b, 0x4b, 0x48, 0x50),
    })
    const address = await foreign.add(artifact)

    await expect(store.get(address)).rejects.toMatchObject({ code: 'INVALID_MAGIC' })
  })

  it('reports a hash collision instead of serving the other artifact', async () => {
    // A hash that maps every artifact to one address is the worst case a
    // caller can hand this store; it must fail loudly, not return foreign bytes.
    const colliding = contentAddressedStore({
      backend: inMemoryBackend(),
      hash: () => 'fixed-address',
      magic: MAGIC,
    })

    await colliding.add(artifact)
    await expect(colliding.add({ ...artifact, payloadVersion: 2 })).rejects.toMatchObject({
      packageName: '@knotkit/cas',
      code: 'ADDRESS_COLLISION',
    })
  })

  it('reports a backend that throws on the write path', async () => {
    const store = contentAddressedStore({
      backend: {
        has: async () => false,
        get: async () => undefined,
        set: async () => {
          throw new Error('disk full')
        },
      },
      hash,
      magic: MAGIC,
    })

    await expect(store.add(artifact)).rejects.toMatchObject({ packageName: '@knotkit/cas', code: 'BACKEND_FAILURE' })
  })

  it('reports a hash whose second call throws, on both add and get', async () => {
    let calls = 0
    const store = contentAddressedStore({
      backend: inMemoryBackend(),
      hash: (bytes) => {
        calls += 1
        if (calls > 1) {
          throw new Error('stateful hash')
        }
        return hash(bytes)
      },
      magic: MAGIC,
    })
    const address = await store.add(artifact)

    await expect(store.add(artifact)).rejects.toMatchObject({ code: 'HASH_FAILURE' })
    await expect(store.get(address)).rejects.toMatchObject({ code: 'HASH_FAILURE' })
  })

  it('reports a hash that throws, and a backend that fails or lies about its type', async () => {
    const throwing = contentAddressedStore({
      backend: inMemoryBackend(),
      hash: () => {
        throw new Error('boom')
      },
      magic: MAGIC,
    })

    expect(() => throwing.addressOf(artifact)).toThrowError(expect.objectContaining({ code: 'HASH_FAILURE' }))

    const backend = inMemoryBackend()
    const store = contentAddressedStore({ backend, hash, magic: MAGIC })
    const address = await store.add(artifact)
    backend.corrupt(address, 'not bytes' as unknown as Uint8Array)

    await expect(store.get(address)).rejects.toMatchObject({ code: 'BACKEND_FAILURE' })
    await expect(store.has('0123456789abcdef')).resolves.toBe(false)

    const failing = contentAddressedStore({
      backend: {
        has: async () => {
          throw new Error('down')
        },
        set: async () => {},
        get: async () => undefined,
      },
      hash,
      magic: MAGIC,
    })

    await expect(failing.has('0123456789abcdef')).rejects.toMatchObject({ code: 'BACKEND_FAILURE' })
  })

  it('rejects an address that no backend can use as a key', async () => {
    const { store } = storeWith()

    for (const address of ['', 'a b', 'x'.repeat(129), '../escape']) {
      await expectInvalidInput(() => store.get(address), 'INVALID_ADDRESS')
      await expectInvalidInput(() => store.has(address), 'INVALID_ADDRESS')
    }
  })

  it('round-trips every generated artifact, and gives distinct artifacts distinct addresses', async () => {
    const { store } = storeWith()
    const seen = new Map()

    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.uint8Array({ minLength: 1, maxLength: 16 }), { minLength: 1, maxLength: 4 }),
        async (payloads) => {
          const sections = payloads.map((bytes, index) => ({ tag: index + 1, bytes }))
          const address = store.addressOf({ ...artifact, sections })
          const previous = seen.get(address)

          if (previous !== undefined) {
            // The same address must mean the same sections; a different set of
            // sections sharing an address is a collision the store must reject.
            return JSON.stringify(previous) === JSON.stringify(payloads)
          }

          seen.set(address, payloads)
          await store.add({ ...artifact, sections })
          const envelope = await store.get(address)

          return (
            envelope !== undefined &&
            envelope.sections.length === sections.length &&
            envelope.sections.every((section, index) => section.tag === index + 1)
          )
        },
      ),
      { numRuns: 25 },
    )
  })
})

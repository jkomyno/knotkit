import type { ArtifactBackend } from 'src'

/** A backend that keeps bytes in a `Map` and counts the calls the store makes through it. */
export interface InMemoryBackend extends ArtifactBackend {
  /** Every address currently stored. */
  readonly addresses: () => string[]
  /** `set` calls made through the store, including overwrites. */
  readonly setCount: () => number
  /** Overwrite an address behind the store's back, to simulate a lying backend. */
  readonly corrupt: (address: string, bytes: Uint8Array) => void
}

/** Build an in-memory {@link InMemoryBackend}. */
export function inMemoryBackend(seed?: ReadonlyMap<string, Uint8Array>): InMemoryBackend {
  const storage = new Map<string, Uint8Array>(seed)
  let writes = 0

  return {
    addresses: (): string[] => [...storage.keys()].toSorted(),
    setCount: (): number => writes,
    corrupt(address: string, bytes: Uint8Array): void {
      storage.set(address, bytes)
    },
    async has(address: string): Promise<boolean> {
      return storage.has(address)
    },
    async set(address: string, bytes: Uint8Array): Promise<void> {
      writes += 1
      storage.set(address, bytes)
    },
    async get(address: string): Promise<Uint8Array | undefined> {
      return storage.get(address)
    },
  }
}

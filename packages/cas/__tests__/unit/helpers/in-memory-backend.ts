import type { ArtifactBackend } from '../../../src'

export interface InMemoryBackend extends ArtifactBackend {
  readonly addresses: () => string[]
  readonly setCount: () => number
  readonly corrupt: (address: string, bytes: Uint8Array) => void
}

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

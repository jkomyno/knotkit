import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

interface BundleChunk {
  readonly type: 'chunk'
  readonly code: string
}

interface BundleAsset {
  readonly type: 'asset'
  readonly source: string | Uint8Array
}

interface BundleOutput {
  readonly output: readonly (BundleChunk | BundleAsset)[]
}

function byteLength(output: BundleOutput | readonly BundleOutput[]): number {
  const builds: readonly BundleOutput[] = Array.isArray(output)
    ? (output as readonly BundleOutput[])
    : [output as BundleOutput]
  return builds.reduce<number>(
    (total, result) =>
      total +
      result.output.reduce<number>(
        (bytes, item) =>
          bytes +
          (item.type === 'chunk'
            ? new TextEncoder().encode(item.code).byteLength
            : typeof item.source === 'string'
              ? new TextEncoder().encode(item.source).byteLength
              : item.source.byteLength),
        0,
      ),
    0,
  )
}

async function bundleEntry(input: string): Promise<number> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    resolve: { conditions: ['@knotkit/source', 'browser', 'import', 'default'] },
    build: {
      write: false,
      minify: false,
      target: 'esnext',
      rollupOptions: { input },
    },
  })
  return byteLength(result as unknown as BundleOutput | readonly BundleOutput[])
}

export async function measureProductionBundleBytes(): Promise<Readonly<Record<'knotkit' | 'bloom-filters', number>>> {
  const packageRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
  return {
    knotkit: await bundleEntry(resolve(packageRoot, 'evaluation/bundle-entry-knotkit.ts')),
    'bloom-filters': await bundleEntry(resolve(packageRoot, 'evaluation/bundle-entry-bloom-filters.ts')),
  }
}

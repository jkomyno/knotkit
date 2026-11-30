async function bundleEntry(input: string): Promise<number> {
  const result = await Bun.build({
    entrypoints: [input],
    conditions: ['@knotkit/source'],
    target: 'browser',
    format: 'esm',
    minify: false,
    splitting: true,
  })

  if (!result.success) {
    throw new AggregateError(result.logs, `Could not bundle ${input}`)
  }

  return result.outputs.reduce((bytes, output) => bytes + output.size, 0)
}

export async function measureProductionBundleBytes(): Promise<Readonly<Record<'knotkit' | 'bloom-filters', number>>> {
  const packageRoot = Bun.fileURLToPath(new URL('../', import.meta.url))

  return {
    knotkit: await bundleEntry(`${packageRoot}/evaluation/bundle-entry-knotkit.ts`),
    'bloom-filters': await bundleEntry(`${packageRoot}/evaluation/bundle-entry-bloom-filters.ts`),
  }
}

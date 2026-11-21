interface ExportManifest {
  readonly exports: Readonly<Record<string, string | Readonly<Record<string, string>>>>
}

export function moduleSubpaths(manifest: ExportManifest) {
  return Object.entries(manifest.exports).filter(([, target]) => typeof target !== 'string')
}

export function moduleDirectories(manifest: ExportManifest): readonly string[] {
  return moduleSubpaths(manifest)
    .map(([subpath]) => subpath.slice(2))
    .filter((directory) => !directory.includes('/'))
}

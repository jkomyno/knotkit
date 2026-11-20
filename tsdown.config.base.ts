import type { UserConfig } from 'tsdown'

/**
 * Shared tsdown configuration for all publishable packages.
 * Package-specific options can be overridden by extending this config.
 */
export const baseConfig = {
  entry: ['src/index.ts'],
  outDir: 'build',

  outExtensions: () => ({
    js: '.mjs',
    dts: '.d.mts',
  }),

  format: ['esm'],
  dts: true,
  clean: true,
  sourcemap: true,
  minify: false,
  target: 'es2023',

  onSuccess() {
    console.info('Build succeeded!')
  },

  // Built-in validation tools
  attw: {
    entrypoints: ['.'],
    enabled: true,
    level: 'error',
    profile: 'esm-only',
  },

  publint: {
    enabled: true,
    level: 'error',
  },
} satisfies UserConfig

/** Adds the `./wire` subpath that holds a package's serialization, so the main entrypoint never loads zod/mini. */
export const wireEntryConfig = {
  entry: ['src/index.ts', 'src/wire.ts'],
  attw: { ...baseConfig.attw, entrypoints: ['.', './wire'] },
} satisfies UserConfig

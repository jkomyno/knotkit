import catalogJson from '../data/catalog.json'
import type { BenchmarkComparison, Catalog, CatalogModule, CatalogProblem } from '../../scripts/lib/repo'

/**
 * The generated catalog: module records, problems, and benchmark timings, as
 * written by `scripts/generate.ts`.
 */
export const catalog = catalogJson as unknown as Catalog

export const modules: readonly CatalogModule[] = catalog.modules
export const problems: readonly CatalogProblem[] = catalog.problems
export const benchmarks = catalog.benchmarks

export function moduleByName(name: string): CatalogModule {
  const record = modules.find((module) => module.name === name)

  if (record === undefined) {
    throw new Error(`No module \`${name}\` in the catalog. Run \`bun run generate\` in apps/docs.`)
  }

  return record
}

export function comparisonById(id: string): BenchmarkComparison | undefined {
  return benchmarks.comparisons.find((comparison) => comparison.id === id)
}

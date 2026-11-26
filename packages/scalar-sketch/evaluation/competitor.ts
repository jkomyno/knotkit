import * as bloomFilterModule from 'bloom-filters/dist/bloom/bloom-filter.js'
import * as countMinSketchModule from 'bloom-filters/dist/sketch/count-min-sketch.js'
import * as hyperLogLogModule from 'bloom-filters/dist/sketch/hyperloglog.js'
import type { RuntimeEvaluationOptions } from './runner.ts'

function defaultExport(module: { readonly default?: unknown }): unknown {
  const value = module.default ?? module

  return typeof value === 'object' && value !== null && 'default' in value
    ? (value as { readonly default: unknown }).default
    : value
}

export const BLOOM_FILTERS_API: RuntimeEvaluationOptions['bloomFilters'] = {
  BloomFilter: defaultExport(bloomFilterModule) as RuntimeEvaluationOptions['bloomFilters']['BloomFilter'],
  HyperLogLog: defaultExport(hyperLogLogModule) as RuntimeEvaluationOptions['bloomFilters']['HyperLogLog'],
  CountMinSketch: defaultExport(countMinSketchModule) as RuntimeEvaluationOptions['bloomFilters']['CountMinSketch'],
}

import { defineProblemConfig } from '../../vitest.config.base.ts'

export default defineProblemConfig(import.meta.url, { datasetTimeout: 120_000, unitTimeout: 30_000 })

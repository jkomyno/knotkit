import { defineProblemConfig } from '../../vitest.config.base.ts'

export default defineProblemConfig(import.meta.url, { datasetTimeout: 60_000, unitTimeout: 30_000 })

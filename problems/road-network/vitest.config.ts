import { defineProblemConfig } from '../../vitest.config.base.ts'

export default defineProblemConfig(import.meta.url, { datasetTimeout: 600_000 })

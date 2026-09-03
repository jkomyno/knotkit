import { runtimeCases } from './cases.ts'

const failures: string[] = []

try {
  for (const runtimeCase of runtimeCases) {
    try {
      runtimeCase.run('webview')
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error))
    }
  }

  document.body.dataset.result = JSON.stringify(failures)
  console.info('knotkit-runtime-complete', document.body.dataset.result)
} catch (error) {
  console.info('knotkit-runtime-error', error instanceof Error ? error.message : String(error))
}

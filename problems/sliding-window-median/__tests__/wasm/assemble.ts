import { readFile } from 'node:fs/promises'
import wabt from 'wabt'

export async function assembleMedian(): Promise<Uint8Array<ArrayBuffer>> {
  const wat = await readFile(new URL('./median.wat', import.meta.url), 'utf8')
  const assembler = await wabt()
  const module = assembler.parseWat('median.wat', wat, { simd: true })

  try {
    module.validate()
    return new Uint8Array(module.toBinary({}).buffer)
  } finally {
    module.destroy()
  }
}

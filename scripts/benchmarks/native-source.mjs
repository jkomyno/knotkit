import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMainThread } from 'node:worker_threads'
import { transformWithOxc } from 'vite'

const root = new URL('../../', import.meta.url).href
const problemSource = pathToFileURL(`${process.cwd()}/src/`)
const isWorkspaceSource = (url) => url?.startsWith(root) && !url.includes('/node_modules/')

// Native ESM preserves live bindings without Vite wrapping hot internal calls in export getters.
if (isMainThread) {
  register(import.meta.url)
}

export async function resolve(specifier, context, nextResolve) {
  if (!isWorkspaceSource(context.parentURL)) {
    return nextResolve(specifier, context)
  }

  if (specifier.startsWith('knotkit/')) {
    const resolved = await nextResolve(specifier, context)

    if (!resolved.url.startsWith(`${root}packages/`) || !resolved.url.endsWith('.ts')) {
      throw new Error(`Expected the @knotkit/source export for ${specifier}, got ${resolved.url}`)
    }

    return resolved
  }

  if (specifier === 'src' || specifier.startsWith('src/')) {
    const entry = specifier === 'src' ? 'index' : specifier.slice(4)

    return nextResolve(new URL(`${entry}.ts`, problemSource).href, context)
  }

  if (specifier.startsWith('.') && specifier.endsWith('.json')) {
    const importAttributes = { type: 'json', ...context.importAttributes }

    return { ...(await nextResolve(specifier, { ...context, importAttributes })), importAttributes }
  }

  try {
    return await nextResolve(specifier, context)
  } catch (error) {
    if (
      !specifier.startsWith('.') ||
      (error.code !== 'ERR_MODULE_NOT_FOUND' && error.code !== 'ERR_UNSUPPORTED_DIR_IMPORT')
    ) {
      throw error
    }

    const suffix = error.code === 'ERR_UNSUPPORTED_DIR_IMPORT' ? '/index.ts' : '.ts'

    return nextResolve(specifier + suffix, context)
  }
}

export async function load(url, context, nextLoad) {
  if (!isWorkspaceSource(url) || !url.endsWith('.ts')) {
    return nextLoad(url, context)
  }

  const filename = fileURLToPath(url)
  const source = await readFile(filename, 'utf8')
  const { code } = await transformWithOxc(source, filename, { target: 'esnext' })

  return { format: 'module', source: code, shortCircuit: true }
}

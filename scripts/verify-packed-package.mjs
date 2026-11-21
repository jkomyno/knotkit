import { $ } from 'bun'

/**
 * Pack the one published package, then prove the tarball is what a caller installs:
 * every subpath in the export map resolves to shipped files, nothing a caller cannot
 * use is shipped, the manifest declares no dependencies, and every subpath imports
 * under Bun and Node.js and resolves its types.
 */

const textDecoder = new TextDecoder()
const repositoryRoot = Bun.fileURLToPath(new URL('..', import.meta.url))
const packageRoot = `${repositoryRoot}/packages`
const privateProblemsRoot = `${repositoryRoot}/problems`

/** Conditions a published subpath may carry. `@knotkit/source` is inert outside this workspace. */
const EXPORT_CONDITIONS = ['@knotkit/source', 'types', 'import', 'default']
const SHIPPED_ROOT_FILES = ['capabilities.json', 'LICENSE', 'README.md', 'THIRD-PARTY-NOTICES.md', 'package.json']
const RUNTIME_DEPENDENCY_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies']

function assert(condition, message = 'Assertion failed') {
  if (!condition) {
    throw new Error(message)
  }
}

function equal(actual, expected, message = `Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`) {
  assert(Object.is(actual, expected), message)
}

async function run(command, cwd) {
  const process = Bun.spawn({ cmd: command, cwd, stdout: 'pipe', stderr: 'pipe' })
  const [exitCode, stdout, stderr] = await Promise.all([
    process.exited,
    new Response(process.stdout).arrayBuffer(),
    new Response(process.stderr).arrayBuffer(),
  ])
  if (exitCode !== 0) {
    throw new Error(`${command.join(' ')} failed:\n${textDecoder.decode(stderr)}`)
  }
  return textDecoder.decode(stdout)
}

async function readJson(path) {
  return Bun.file(path).json()
}

/** The subpaths that are modules, as `[subpath, conditions]`; plain files such as `./package.json` are excluded. */
function moduleSubpaths(manifest) {
  return Object.entries(manifest.exports).filter(([, target]) => typeof target !== 'string')
}

function verifyPackedManifest(manifest, packedManifest) {
  const { name } = manifest
  equal(packedManifest.name, name)
  equal(packedManifest.version, manifest.version)
  equal(packedManifest.private, false, `${name} must remain publishable`)
  equal(packedManifest.type, 'module', `${name} must be ESM`)
  equal(packedManifest.main, undefined, `${name} must not expose a CJS main`)
  equal(packedManifest.module, undefined, `${name} must not use the legacy module field`)
  equal(packedManifest.publishConfig?.access, 'public')
  equal(packedManifest.engines?.node, '>=22.12.0', `${name} must declare the supported Node.js range`)
  equal(packedManifest.engines?.bun, undefined, `${name} must not pin a Bun version`)
  equal(packedManifest.exports?.['.'], undefined, `${name} must not expose a root entrypoint; a module is a subpath`)

  for (const field of RUNTIME_DEPENDENCY_FIELDS) {
    equal(
      Object.keys(packedManifest[field] ?? {}).length,
      0,
      `${name} must install with no dependencies, but declares ${field}`,
    )
  }

  for (const [subpath, conditions] of moduleSubpaths(packedManifest)) {
    for (const condition of Object.keys(conditions)) {
      assert(EXPORT_CONDITIONS.includes(condition), `${name}${subpath.slice(1)} exposes the "${condition}" condition`)
    }
    equal(conditions.import, conditions.default, `${name}${subpath.slice(1)} must resolve import and default alike`)
  }
}

function verifyPackedFiles(manifest, files) {
  const shipped = new Set(files.map((file) => file.slice('package/'.length)))

  for (const file of SHIPPED_ROOT_FILES) {
    assert(shipped.has(file), `${manifest.name} is missing ${file}`)
  }

  for (const [subpath, conditions] of moduleSubpaths(manifest)) {
    for (const condition of ['types', 'import']) {
      const target = conditions[condition].slice('./'.length)
      assert(
        shipped.has(target),
        `${manifest.name}${subpath.slice(1)} points "${condition}" at ${target}, which is not packed`,
      )
    }
    if (!subpath.endsWith('/wire')) {
      const directory = subpath.slice('./'.length)
      assert(shipped.has(`${directory}/README.md`), `${directory} is missing its README`)
      assert(
        shipped.has(`${directory}/knotkit.capability.json`),
        `${directory} is missing its capability record, so a consumer cannot route to it from node_modules`,
      )
    }
  }

  for (const file of shipped) {
    const inBuild = file.startsWith('build/')
    assert(
      !inBuild || file.endsWith('.mjs') || file.endsWith('.d.mts'),
      `${manifest.name} packs non-ESM build output: ${file}`,
    )
    assert(!file.includes('/src/') && !file.includes('/__tests__/'), `${manifest.name} packs unbuilt sources: ${file}`)
    assert(!file.endsWith('/demo.ts'), `${manifest.name} packs checkout-only demo code: ${file}`)
  }
}

function consumerSource(specifiers) {
  const imports = specifiers.map((specifier, index) => `import * as module${index} from '${specifier}'`).join('\n')
  const modules = specifiers.map((_, index) => `module${index}`).join(', ')
  return `${imports}\n\nconst modules = [${modules}]\n\nfor (const module of modules) {\n  if (Object.keys(module).length === 0) throw new Error('A packed module exposed no ESM exports')\n}\n`
}

async function verifyInstalledConsumer(manifest, tarball, temporaryRoot) {
  const consumerDirectory = `${temporaryRoot}/consumer`
  await $`mkdir -p ${consumerDirectory}`
  const dependencies = { [manifest.name]: Bun.pathToFileURL(tarball).href }
  await Bun.write(
    `${consumerDirectory}/package.json`,
    `${JSON.stringify({ private: true, type: 'module', engines: { node: '>=22.12.0' }, dependencies }, null, 2)}\n`,
  )
  await run(['bun', 'install', '--ignore-scripts'], consumerDirectory)

  const installed = (await run(['ls', `${consumerDirectory}/node_modules`], consumerDirectory)).trim().split('\n')
  equal(
    installed.filter((entry) => !entry.startsWith('.')).join(','),
    manifest.name,
    `Installing ${manifest.name} must add no other package`,
  )

  const moduleDirectories = moduleSubpaths(manifest)
    .map(([subpath]) => subpath.slice(2))
    .filter((directory) => !directory.includes('/'))
  for (const directory of moduleDirectories) {
    const moduleRoot = `${consumerDirectory}/node_modules/${manifest.name}/${directory}`
    const readme = await Bun.file(`${moduleRoot}/README.md`).text()
    for (const [image] of readme.matchAll(/(?<=\()\.\/figures\/[\w-]+\.png(?=\))/g)) {
      assert(
        await Bun.file(`${moduleRoot}/${image}`).exists(),
        `${directory} README points to a missing image: ${image}`,
      )
    }
  }

  const indexSpecifier = JSON.stringify(`${manifest.name}/capabilities.json`)
  const indexPath = (await run(['node', '-p', `require.resolve(${indexSpecifier})`], consumerDirectory)).trim()
  const capabilities = await readJson(indexPath)
  equal(capabilities.schemaVersion, 1, 'The selection skill expects capability index schema version 1')
  equal(capabilities.package, manifest.name, 'The installed capability index must name the installed package')
  equal(
    capabilities.version,
    manifest.version,
    'The installed capability index must match the installed package version',
  )

  const specifiers = moduleSubpaths(manifest).map(([subpath]) => `${manifest.name}${subpath.slice(1)}`)
  await Bun.write(`${consumerDirectory}/runtime.mjs`, consumerSource(specifiers))
  await Bun.write(`${consumerDirectory}/types.mts`, consumerSource(specifiers))
  await Bun.write(
    `${consumerDirectory}/tsconfig.json`,
    `${JSON.stringify({ compilerOptions: { lib: ['ES2023'], module: 'ESNext', moduleResolution: 'Bundler', noEmit: true, skipLibCheck: false, strict: true, target: 'ES2023' }, include: ['types.mts'] }, null, 2)}\n`,
  )
  await run(
    [
      'bun',
      '--bun',
      `${repositoryRoot}/node_modules/typescript/bin/tsc`,
      '--project',
      `${consumerDirectory}/tsconfig.json`,
    ],
    consumerDirectory,
  )
  await run(['bun', `${consumerDirectory}/runtime.mjs`], consumerDirectory)
  await run(['node', `${consumerDirectory}/runtime.mjs`], consumerDirectory)
  return specifiers.length
}

const manifest = await readJson(`${packageRoot}/package.json`)
equal(manifest.private, false, `${manifest.name} must be explicitly publishable`)
for await (const manifestPath of new Bun.Glob('*/package.json').scan({ cwd: privateProblemsRoot })) {
  const problem = await readJson(`${privateProblemsRoot}/${manifestPath}`)
  equal(problem.private, true, `${problem.name} must stay private`)
}

const temporaryRoot = `${Bun.env.TMPDIR ?? '/tmp'}/knotkit-packed-${crypto.randomUUID()}`
try {
  const tarballsDirectory = `${temporaryRoot}/tarballs`
  await $`mkdir -p ${tarballsDirectory}`
  await run(['bun', 'pm', 'pack', '--destination', tarballsDirectory, '--quiet'], packageRoot)
  const tarball = `${tarballsDirectory}/${manifest.name}-${manifest.version}.tgz`

  const packedManifest = JSON.parse(await run(['tar', '-xOf', tarball, 'package/package.json'], repositoryRoot))
  const files = (await run(['tar', '-tzf', tarball], repositoryRoot)).trim().split('\n')
  verifyPackedManifest(manifest, packedManifest)
  verifyPackedFiles(packedManifest, files)
  const subpaths = await verifyInstalledConsumer(packedManifest, tarball, temporaryRoot)
  const bytes = Bun.file(tarball).size
  console.info(
    `Verified ${manifest.name}@${manifest.version}: ${subpaths} ESM-only subpaths, ${files.length} files, ${Math.round(bytes / 1024)} kB packed, no dependencies.`,
  )
} finally {
  await $`rm -rf ${temporaryRoot}`
}

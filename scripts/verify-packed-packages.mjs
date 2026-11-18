import { $ } from 'bun'

const textDecoder = new TextDecoder()
const repositoryRoot = Bun.fileURLToPath(new URL('..', import.meta.url))
const publicPackagesRoot = `${repositoryRoot}/packages`
const privateProblemsRoot = `${repositoryRoot}/problems`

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

async function readWorkspaces(root) {
  const workspaces = []
  for await (const manifestPath of new Bun.Glob('*/package.json').scan({ cwd: root })) {
    const directory = manifestPath.slice(0, -'/package.json'.length)
    const path = `${root}/${directory}`
    workspaces.push({ directory, manifest: await readJson(`${path}/package.json`), path })
  }
  return workspaces.toSorted((left, right) => left.directory.localeCompare(right.directory))
}

function hasCondition(value, condition) {
  if (Array.isArray(value)) {
    return value.some((item) => hasCondition(item, condition))
  }
  if (value === null || typeof value !== 'object') {
    return false
  }
  return Object.entries(value).some(([key, item]) => key === condition || hasCondition(item, condition))
}

function tarballName(packageName, version) {
  return `${packageName.replace('@', '').replaceAll('/', '-')}-${version}.tgz`
}

function toFileSpecifier(path) {
  return Bun.pathToFileURL(path).href
}

async function packPackage(workspace, tarballsDirectory) {
  const filename = tarballName(workspace.manifest.name, workspace.manifest.version)
  await run(['bun', 'pm', 'pack', '--destination', tarballsDirectory, '--quiet'], workspace.path)
  return `${tarballsDirectory}/${filename}`
}

async function readPackedManifest(tarball) {
  return JSON.parse(await run(['tar', '-xOf', tarball, 'package/package.json'], repositoryRoot))
}

async function listPackedFiles(tarball) {
  return (await run(['tar', '-tzf', tarball], repositoryRoot)).trim().split('\n')
}

function verifyPackedManifest(workspace, packedManifest, publicVersions) {
  const { name } = workspace.manifest
  equal(packedManifest.name, name)
  equal(packedManifest.private, false, `${name} must remain publishable`)
  equal(packedManifest.type, 'module', `${name} must be ESM`)
  equal(packedManifest.types, './build/index.d.mts')
  equal(packedManifest.main, undefined, `${name} must not expose a CJS main`)
  equal(packedManifest.module, undefined, `${name} must not use the legacy module field`)
  equal(packedManifest.publishConfig?.access, 'public')
  equal(packedManifest.engines?.node, '>=22.12.0', `${name} must declare the supported Node.js range`)
  equal(packedManifest.engines?.bun, undefined, `${name} must not pin a Bun version`)

  const rootExport = packedManifest.exports?.['.']
  equal(rootExport?.types, './build/index.d.mts')
  equal(rootExport?.import, './build/index.mjs')
  equal(rootExport?.default, './build/index.mjs')
  equal(hasCondition(packedManifest.exports, 'require'), false, `${name} must not expose a require condition`)

  for (const dependencyField of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [dependency, range] of Object.entries(packedManifest[dependencyField] ?? {})) {
      equal(
        typeof range === 'string' && !range.startsWith('workspace:'),
        true,
        `${name} contains an unreplaced workspace range for ${dependency}`,
      )
      const publicVersion = publicVersions.get(dependency)
      if (publicVersion !== undefined) {
        equal(range, publicVersion, `${name} must depend on the packed ${dependency} version`)
      }
    }
  }
}

function verifyPackedFiles(packageName, files) {
  equal(
    files.some((file) => file.endsWith('/build/index.mjs')),
    true,
    `${packageName} is missing its ESM entrypoint`,
  )
  equal(
    files.some((file) => file.endsWith('/build/index.d.mts')),
    true,
    `${packageName} is missing its ESM declaration entrypoint`,
  )
  equal(
    files.includes('package/knotkit.capability.json'),
    true,
    `${packageName} is missing its capability record, so a consumer cannot route to it from node_modules`,
  )
  const hasNonEsmBuildOutput = files.some(
    (file) =>
      file.startsWith('package/build/') &&
      (file.endsWith('.js') || file.endsWith('.cjs') || file.endsWith('.d.ts') || file.endsWith('.d.cts')),
  )
  equal(hasNonEsmBuildOutput, false, `${packageName} contains non-ESM build output`)
}

function consumerSource(packageNames) {
  const imports = packageNames
    .map((packageName, index) => `import * as package${index} from '${packageName}'`)
    .join('\n')
  const modules = packageNames.map((_, index) => `package${index}`).join(', ')
  return `${imports}\n\nconst packages = [${modules}]\n\nfor (const packageModule of packages) {\n  if (Object.keys(packageModule).length === 0) throw new Error('A packed package exposed no ESM exports')\n}\n`
}

async function verifyInstalledConsumer(publicPackages, tarballs, temporaryRoot) {
  const consumerDirectory = `${temporaryRoot}/consumer`
  await $`mkdir -p ${consumerDirectory}`
  const dependencies = Object.fromEntries(
    publicPackages.map((workspace, index) => [workspace.manifest.name, toFileSpecifier(tarballs[index])]),
  )
  await Bun.write(
    `${consumerDirectory}/package.json`,
    `${JSON.stringify({ private: true, type: 'module', engines: { node: '>=22.12.0' }, dependencies, overrides: dependencies }, null, 2)}\n`,
  )
  await run(['bun', 'install', '--ignore-scripts'], consumerDirectory)

  const packageNames = publicPackages.map((workspace) => workspace.manifest.name)
  await Bun.write(`${consumerDirectory}/runtime.mjs`, consumerSource(packageNames))
  await Bun.write(`${consumerDirectory}/types.mts`, consumerSource(packageNames))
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
}

const publicPackages = await readWorkspaces(publicPackagesRoot)
const privateProblems = await readWorkspaces(privateProblemsRoot)
assert(publicPackages.length > 0, 'Expected at least one public package')
for (const workspace of publicPackages) {
  equal(workspace.manifest.private, false, `${workspace.manifest.name} must be explicitly publishable`)
}
for (const workspace of privateProblems) {
  equal(workspace.manifest.private, true, `${workspace.manifest.name} must stay private`)
}

const temporaryRoot = `${Bun.env.TMPDIR ?? '/tmp'}/knotkit-packed-${crypto.randomUUID()}`
try {
  const tarballsDirectory = `${temporaryRoot}/tarballs`
  await $`mkdir -p ${tarballsDirectory}`
  const tarballs = await Promise.all(publicPackages.map((workspace) => packPackage(workspace, tarballsDirectory)))
  const publicVersions = new Map(
    publicPackages.map((workspace) => [workspace.manifest.name, workspace.manifest.version]),
  )
  for (const [index, workspace] of publicPackages.entries()) {
    verifyPackedManifest(workspace, await readPackedManifest(tarballs[index]), publicVersions)
    verifyPackedFiles(workspace.manifest.name, await listPackedFiles(tarballs[index]))
  }
  await verifyInstalledConsumer(publicPackages, tarballs, temporaryRoot)
  console.info(`Verified ${publicPackages.length} ESM-only packed packages; private problems were excluded.`)
} finally {
  await $`rm -rf ${temporaryRoot}`
}

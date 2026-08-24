import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const publicPackagesRoot = join(repositoryRoot, 'packages')
const privateProblemsRoot = join(repositoryRoot, 'problems')

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

async function readWorkspaces(root) {
  const directories = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted()

  return Promise.all(
    directories.map(async (directory) => {
      const path = join(root, directory)
      const manifest = await readJson(join(path, 'package.json'))
      return { directory, manifest, path }
    }),
  )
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

function toFileSpecifier(from, to) {
  return `file:${relative(from, to).split(sep).join('/')}`
}

async function packPackage(workspace, tarballsDirectory) {
  const output = join(tarballsDirectory, tarballName(workspace.manifest.name, workspace.manifest.version))

  await execFileAsync('pnpm', ['pack', '--out', output], {
    cwd: workspace.path,
  })

  return output
}

async function readPackedManifest(tarball) {
  const { stdout } = await execFileAsync('tar', ['-xOf', tarball, 'package/package.json'])
  return JSON.parse(stdout)
}

async function listPackedFiles(tarball) {
  const { stdout } = await execFileAsync('tar', ['-tzf', tarball])
  return stdout.trim().split('\n')
}

function verifyPackedManifest(workspace, packedManifest, publicVersions) {
  const { name } = workspace.manifest

  assert.equal(packedManifest.name, name)
  assert.equal(packedManifest.private, false, `${name} must remain publishable`)
  assert.equal(packedManifest.type, 'module', `${name} must be ESM`)
  assert.equal(packedManifest.types, './build/index.d.mts')
  assert.equal(packedManifest.main, undefined, `${name} must not expose a CJS main`)
  assert.equal(packedManifest.module, undefined, `${name} must not use the legacy module field`)
  assert.equal(packedManifest.publishConfig?.access, 'public')
  assert.equal(packedManifest.engines?.node, '>=24')

  const rootExport = packedManifest.exports?.['.']
  assert.equal(rootExport?.types, './build/index.d.mts')
  assert.equal(rootExport?.import, './build/index.mjs')
  assert.equal(rootExport?.default, './build/index.mjs')
  assert.equal(hasCondition(packedManifest.exports, 'require'), false, `${name} must not expose a require condition`)

  for (const dependencyField of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [dependency, range] of Object.entries(packedManifest[dependencyField] ?? {})) {
      assert.equal(
        range.startsWith('workspace:'),
        false,
        `${name} contains an unreplaced workspace range for ${dependency}`,
      )

      const publicVersion = publicVersions.get(dependency)
      if (publicVersion !== undefined) {
        assert.equal(range, publicVersion, `${name} must depend on the packed ${dependency} version`)
      }
    }
  }
}

function verifyPackedFiles(packageName, files) {
  assert.equal(
    files.some((file) => file.endsWith('/build/index.mjs')),
    true,
    `${packageName} is missing its ESM entrypoint`,
  )
  assert.equal(
    files.some((file) => file.endsWith('/build/index.d.mts')),
    true,
    `${packageName} is missing its ESM declaration entrypoint`,
  )
  const hasNonEsmBuildOutput = files.some(
    (file) =>
      file.startsWith('package/build/') &&
      (file.endsWith('.js') || file.endsWith('.cjs') || file.endsWith('.d.ts') || file.endsWith('.d.cts')),
  )

  assert.equal(hasNonEsmBuildOutput, false, `${packageName} contains non-ESM build output`)
}

function consumerSource(packageNames) {
  const imports = packageNames
    .map((packageName, index) => `import * as package${index} from '${packageName}'`)
    .join('\n')
  const modules = packageNames.map((_, index) => `package${index}`).join(', ')

  return `${imports}\n\nconst packages = [${modules}]\n\nfor (const packageModule of packages) {\n  if (Object.keys(packageModule).length === 0) {\n    throw new Error('A packed package exposed no ESM exports')\n  }\n}\n`
}

async function verifyInstalledConsumer(publicPackages, tarballs, temporaryRoot) {
  const consumerDirectory = join(temporaryRoot, 'consumer')
  await writeFile(join(temporaryRoot, '.gitignore'), '*\n')
  await mkdir(consumerDirectory)

  const dependencies = Object.fromEntries(
    publicPackages.map((workspace, index) => [
      workspace.manifest.name,
      toFileSpecifier(consumerDirectory, tarballs[index]),
    ]),
  )

  await writeFile(
    join(consumerDirectory, 'package.json'),
    `${JSON.stringify(
      {
        private: true,
        type: 'module',
        engines: { node: '>=24' },
        dependencies,
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(consumerDirectory, 'pnpm-workspace.yaml'),
    `overrides:\n${Object.entries(dependencies)
      .map(([packageName, tarball]) => `  '${packageName}': '${tarball}'`)
      .join('\n')}\n`,
  )

  await execFileAsync('pnpm', ['install', '--ignore-scripts', '--no-lockfile', '--config.engine-strict=true'], {
    cwd: consumerDirectory,
  })

  const packageNames = publicPackages.map((workspace) => workspace.manifest.name)
  await writeFile(join(consumerDirectory, 'runtime.mjs'), consumerSource(packageNames))
  await writeFile(join(consumerDirectory, 'types.mts'), consumerSource(packageNames))
  await writeFile(
    join(consumerDirectory, 'tsconfig.json'),
    `${JSON.stringify(
      {
        compilerOptions: {
          lib: ['ES2023'],
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          noEmit: true,
          skipLibCheck: false,
          strict: true,
          target: 'ES2023',
        },
        include: ['types.mts'],
      },
      null,
      2,
    )}\n`,
  )

  await execFileAsync(process.execPath, [
    join(repositoryRoot, 'node_modules/typescript/bin/tsc'),
    '--project',
    join(consumerDirectory, 'tsconfig.json'),
  ])
  await execFileAsync(process.execPath, [join(consumerDirectory, 'runtime.mjs')])
}

const publicPackages = await readWorkspaces(publicPackagesRoot)
const privateProblems = await readWorkspaces(privateProblemsRoot)

assert.ok(publicPackages.length > 0, 'Expected at least one public package')
for (const workspace of publicPackages) {
  assert.equal(workspace.manifest.private, false, `${workspace.manifest.name} must be explicitly publishable`)
}
for (const workspace of privateProblems) {
  assert.equal(workspace.manifest.private, true, `${workspace.manifest.name} must stay private`)
}

const temporaryRoot = await mkdtemp(join(tmpdir(), 'knotkit-packed-'))

try {
  const tarballsDirectory = join(temporaryRoot, 'tarballs')
  await mkdir(tarballsDirectory)

  const tarballs = await Promise.all(publicPackages.map((workspace) => packPackage(workspace, tarballsDirectory)))
  const publicVersions = new Map(
    publicPackages.map((workspace) => [workspace.manifest.name, workspace.manifest.version]),
  )

  for (const [index, workspace] of publicPackages.entries()) {
    const packedManifest = await readPackedManifest(tarballs[index])
    verifyPackedManifest(workspace, packedManifest, publicVersions)
    verifyPackedFiles(workspace.manifest.name, await listPackedFiles(tarballs[index]))
  }

  await verifyInstalledConsumer(publicPackages, tarballs, temporaryRoot)
  console.info(`Verified ${publicPackages.length} ESM-only packed packages; private problems were excluded.`)
} finally {
  await rm(temporaryRoot, { force: true, recursive: true })
}

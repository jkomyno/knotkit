import { $ } from 'bun'

const branch = process.env.WORKERS_CI_BRANCH

if (process.env.WORKERS_CI && !branch) {
  throw new Error('Workers Builds must provide WORKERS_CI_BRANCH to select the deploy target.')
}

const command = branch && branch !== 'main' ? 'preview' : 'deploy'
console.log(`Running wrangler ${command}${branch ? ` for ${branch}` : ''}`)
process.exitCode = (await $`wrangler ${command} ${process.argv.slice(2)}`.nothrow()).exitCode

import { assembleMedian } from './assemble'

const outdir = 'build/bounded-median'
await Bun.build({
  entrypoints: ['./__tests__/bench/bounded-median.ts'],
  outdir,
  target: 'browser',
  format: 'iife',
  conditions: ['@knotkit/source'],
  plugins: [
    {
      name: 'assemble-median-wat',
      setup(build) {
        build.onLoad({ filter: /median\.wat$/ }, async () => ({
          contents: `export default new Uint8Array([${(await assembleMedian()).join(',')}])`,
          loader: 'js',
        }))
      },
    },
  ],
  throw: true,
})
await Bun.write(
  `${outdir}/index.html`,
  `<!doctype html>
<meta charset="utf-8"><title>Bounded sliding-window medians</title>
<pre id="results">Running…</pre>
<script src="./bounded-median.js"></script>
`,
)

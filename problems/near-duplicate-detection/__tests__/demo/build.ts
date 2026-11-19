import { fileURLToPath } from 'node:url'

const result = await Bun.build({
  entrypoints: [fileURLToPath(new URL('./main.ts', import.meta.url))],
  target: 'browser',
  format: 'iife',
  conditions: ['@knotkit/source'],
  throw: true,
})
const script = (await result.outputs[0].text()).replaceAll(/<\/script/gi, '<\\/script')

await Bun.write(
  fileURLToPath(new URL('../../build/demo/index.html', import.meta.url)),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Near-duplicate detection · Knotkit</title>
  <style>
    :root {
      color-scheme: light;
      font: 1rem/1.5 system-ui, sans-serif;
      color: #222a25;
      background: #f7f7f0;
      --border: #d5d9cd;
      --muted: #4c6055;
      --model: #216455;
      --measured: #9a3819;
    }

    * { box-sizing: border-box; }
    body { margin: 0; }
    main { width: min(100% - 2rem, 68rem); margin: 0 auto; padding: 2.5rem 0; }
    h1, h2 { font-family: Georgia, serif; line-height: 1.15; }
    h1 { margin: 0; font-size: clamp(2.25rem, 6vw, 3.5rem); letter-spacing: -.045em; }
    h2 { margin: 0 0 .75rem; font-size: 1.6rem; }
    p { margin: .5rem 0; }
    section { margin-top: 1.75rem; }
    .intro, .caption { color: var(--muted); }
    .intro { max-width: 60ch; }
    .caption { font-size: .875rem; }
    fieldset, figure { margin: 0; }
    .controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: 1rem;
      padding: .9rem 1rem; border: 1px solid var(--border); }
    legend { padding-inline: .35rem; }
    .control { display: grid; grid-template-columns: 1fr auto; column-gap: .75rem; }
    input { grid-column: 1 / -1; width: 100%; margin: .5rem 0 0; accent-color: var(--model); }
    output, dd, td { font-variant-numeric: tabular-nums; }
    dl { display: flex; flex-wrap: wrap; gap: 1rem 2rem; margin: 1rem 0 0; }
    dt { font-size: .875rem; color: var(--muted); }
    dd { margin: 0; font: 1.65rem Georgia, serif; }
    .plot { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 1rem 1.5rem; }
    canvas { display: block; width: 100%; height: auto; }
    figcaption { display: flex; gap: 1rem; flex-wrap: wrap; color: var(--muted); font-size: .875rem; }
    .model { color: var(--model); }
    .measured { color: var(--measured); }
    table { border-collapse: collapse; width: 100%; font-size: .875rem; }
    th, td { padding: .32rem .4rem; border-bottom: 1px solid var(--border); text-align: right; white-space: nowrap; }
    th:first-child, td:first-child { text-align: left; }
    select { font: inherit; padding: .35rem; max-width: 100%; background: white; color: inherit; }
    ol { margin-block: .75rem 0; padding-inline-start: 1.75rem; }
    li { margin: .25rem 0; }
    details { overflow-wrap: anywhere; }
    details p { max-width: 72ch; color: var(--muted); }
    #demo-error { color: #912619; }
    input:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid #216455; outline-offset: 3px; }
    @media (max-width: 48rem) { .plot { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
<main>
  <header>
    <h1>Near-duplicate detection</h1>
    <p class="intro">Compare MinHash banding with exhaustive Jaccard scoring on a seeded corpus of text chunks.
      A pair qualifies at Jaccard similarity ≥ <span id="threshold"></span> over <span id="shingle-length"></span>-word shingles.</p>
  </header>
  <section aria-label="Banding experiment">
    <fieldset class="controls" id="controls" disabled>
      <legend>Banding</legend>
      <div class="control">
        <label for="band-count">Bands</label>
        <output id="band-count-value" for="band-count"></output>
        <input id="band-count" type="range" min="1" step="1">
      </div>
      <div class="control">
        <label for="rows-per-band">Rows per band</label>
        <output id="rows-per-band-value" for="rows-per-band"></output>
        <input id="rows-per-band" type="range" min="2" step="1">
      </div>
    </fieldset>
    <p class="caption"><span id="used-rows"></span> of <span id="signature-size"></span> signature coordinates used</p>
    <p id="computing" role="status">Computing signatures and exhaustive results…</p>
    <p id="demo-error" role="alert" hidden></p>
    <dl aria-label="Verification results">
      <div><dt>Candidates scored</dt><dd id="candidate-count"></dd></div>
      <div><dt>Exhaustive pairs</dt><dd id="pair-count"></dd></div>
      <div><dt>Verified pairs</dt><dd id="verified-count"></dd></div>
      <div><dt>Recall</dt><dd id="recall"></dd></div>
    </dl>
  </section>
  <section aria-labelledby="curve-heading">
    <h2 id="curve-heading">Candidate rate by Jaccard similarity</h2>
    <div class="plot">
      <figure>
        <canvas id="curve" width="540" height="288" aria-label="Modeled curve and measured rates, with values in the adjacent table"></canvas>
        <figcaption>
          <span><b class="model" aria-hidden="true">━</b> Independent-band model</span>
          <span><b class="measured" aria-hidden="true">●</b> Measured by bin</span>
        </figcaption>
        <p class="caption">The model is 1 − (1 − s<sup>r</sup>)<sup>b</sup> for similarity <var>s</var>, <var>r</var> rows per band,
          and <var>b</var> bands. Points use each bin’s mean similarity.</p>
      </figure>
      <table aria-label="Candidate rates by similarity bin">
        <thead><tr><th scope="col">Jaccard</th><th scope="col">Pairs</th><th scope="col">Measured</th><th scope="col">Model avg.</th></tr></thead>
        <tbody id="bins"></tbody>
      </table>
    </div>
  </section>
  <section aria-labelledby="groups-heading">
    <h2 id="groups-heading">Near-duplicate groups</h2>
    <label for="group-select">Inspect a group</label>
    <select id="group-select" disabled></select>
    <ol id="group-documents"></ol>
  </section>
</main>
<script>${script}</script>
</body>
</html>
`,
)

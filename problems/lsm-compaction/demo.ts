import type { Demo, DemoResult, Note } from '../../scripts/demos/types'
import { overlapDemo } from './overlap-demo'
import { pointLookupDemo } from './read-demo'
import { COMPACTION_PRESETS } from './src'
import { FANOUTS, FLUSH_ENTRIES, TRACE_SEED, type TraceShape, compactionTrace, replayTrace } from './src/trace'

const labels = { 'size-tiered': 'Size-tiered', leveled: 'Leveled' }
const defaultFanout = 4

interface Path {
  readonly label: string
  readonly colorIndex: number
  readonly x: readonly number[]
  readonly y: readonly number[]
}

function beaten(path: Path, by: Path): number {
  return path.x.filter((x, index) => {
    const y = path.y[index]

    return by.x.some((other, at) => other <= x && by.y[at] <= y && (other < x || by.y[at] < y))
  }).length
}

function dominanceTitle(tiered: Path, leveled: Path): string {
  const [winner, loser] = beaten(leveled, tiered) >= beaten(tiered, leveled) ? [tiered, leveled] : [leveled, tiered]
  const wins = beaten(loser, winner)
  const losses = beaten(winner, loser)
  const back = losses === 0 ? 'none' : String(losses)

  return `${winner.label} matches or beats ${wins} of ${FANOUTS.length} ${loser.label.toLowerCase()} fanouts on both axes; ${loser.label.toLowerCase()} beats ${back}`
}

const AXES_PT = { width: 480, height: 170 }
const CHAR_PT = 4.8
const LINE_PT = 10
const PLACEMENTS = [
  'right',
  'left',
  'above',
  'below',
  'above-right',
  'above-left',
  'below-right',
  'below-left',
] as const satisfies readonly NonNullable<Note['placement']>[]

type Box = readonly [left: number, bottom: number, right: number, top: number]

function boxAt(
  point: readonly [number, number],
  text: string,
  placement: (typeof PLACEMENTS)[number],
  gap: number,
): Box {
  const [x, y] = point
  const width = text.length * CHAR_PT

  if (placement === 'right') {
    return [x + gap, y - LINE_PT / 2, x + gap + width, y + LINE_PT / 2]
  }

  if (placement === 'left') {
    return [x - gap - width, y - LINE_PT / 2, x - gap, y + LINE_PT / 2]
  }

  if (placement === 'above' || placement === 'below') {
    const bottom = placement === 'above' ? y + gap : y - gap - LINE_PT

    return [x - width / 2, bottom, x + width / 2, bottom + LINE_PT]
  }

  const diagonal = gap * 0.7
  const left = placement.endsWith('right') ? x + diagonal : x - diagonal - width
  const bottom = placement.startsWith('above') ? y + diagonal : y - diagonal - LINE_PT

  return [left, bottom, left + width, bottom + LINE_PT]
}

function distanceToBox([x, y]: readonly [number, number], [left, bottom, right, top]: Box): number {
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(bottom - y, 0, y - top))
}

function overlaps(a: Box, b: Box): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

function scale(values: readonly number[], size: number): (value: number) => number {
  const low = Math.min(...values)
  const span = Math.max(...values) - low || 1

  return (value) => (0.045 + (0.91 * (value - low)) / span) * size
}

/** Label every dot with its fanout and name each path at one end, choosing the side clear of both paths. */
function fanoutLabels(paths: readonly Path[]): Note[] {
  const xs = paths.flatMap(({ x }) => x)
  const ys = paths.flatMap(({ y }) => y)
  const toX = scale(xs, AXES_PT.width)
  const toY = scale(ys, AXES_PT.height)
  const points = paths.map(({ x, y }) => x.map((value, index): [number, number] => [toX(value), toY(y[index])]))
  const ink = points.flatMap((path) =>
    path.flatMap((point, index) => {
      const next = path[index + 1]

      if (next === undefined) {
        return [point]
      }

      const steps = Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / 2)

      return Array.from({ length: steps }, (_, step): [number, number] => [
        point[0] + ((next[0] - point[0]) * step) / steps,
        point[1] + ((next[1] - point[1]) * step) / steps,
      ])
    }),
  )
  const frame: Box = [0, 0, AXES_PT.width, AXES_PT.height]
  const placed: Box[] = []
  const choose = (series: number, indexes: readonly number[], text: (index: number) => string, gap: number) => {
    const options = indexes.flatMap((index) =>
      PLACEMENTS.map((placement) => {
        const box = boxAt(points[series][index], text(index), placement, gap)
        const clearance = Math.min(...ink.map((point) => distanceToBox(point, box)))
        const inside = box[0] >= frame[0] && box[2] <= frame[2] + 20 && box[1] >= frame[1] - 4 && box[3] <= frame[3] + 4
        const collides = placed.some((other) => overlaps(other, box))

        return { index, placement, box, score: Math.min(clearance, 12) - (inside ? 0 : 100) - (collides ? 50 : 0) }
      }),
    )
    const best = options.reduce((left, right) => (right.score > left.score ? right : left))

    placed.push(best.box)
    return {
      x: paths[series].x[best.index],
      y: paths[series].y[best.index],
      text: text(best.index),
      placement: best.placement,
      colorIndex: paths[series].colorIndex,
    }
  }
  const names = paths.map((path, series) =>
    choose(series, [0, path.x.length - 1], (index) => `${path.label.toLowerCase()}, fanout ${FANOUTS[index]}`, 12),
  )
  const numbers = paths.flatMap((path, series) =>
    path.x.flatMap((x, index) =>
      x === names[series].x && path.y[index] === names[series].y
        ? []
        : [{ ...choose(series, [index], (fanout) => String(FANOUTS[fanout]), 5), leader: false }],
    ),
  )

  return [...names, ...numbers]
}

function compare(shape: TraceShape): DemoResult {
  const trace = compactionTrace(shape)
  const results = (['size-tiered', 'leveled'] as const).map((kind, colorIndex) => {
    const samples = FANOUTS.map((fanout) => {
      return replayTrace(COMPACTION_PRESETS[kind], { flushEntries: FLUSH_ENTRIES, fanout }, trace).stats
    })

    return { label: labels[kind], colorIndex, samples }
  })
  const operations = trace.reduce((count, batch) => count + batch.updates.length, 0)
  const { pointQueries, rangeQueries } = results[0].samples[0]
  const paths = results.map(({ label, colorIndex, samples }) => ({
    label,
    colorIndex,
    x: samples.map((sample) => (sample.flushedBytes + sample.compactedBytes) / sample.inputBytes),
    y: samples.map((sample) => sample.pointRunProbes / sample.pointQueries),
  }))
  const [tiered, leveled] = paths

  return {
    summary: [
      `${shape === 'update-heavy' ? 'Skewed updates and deletes' : 'Distinct inserts'}, seed 0x${TRACE_SEED.toString(16)}.`,
      `${operations} updates, ${pointQueries} point lookups, ${rangeQueries} range scans per policy.`,
      `Fanout ${defaultFanout} of the ${FANOUTS[0]}–${FANOUTS[FANOUTS.length - 1]} sweep:`,
      ...results.map(({ label, samples }) => {
        const sample = samples[FANOUTS.indexOf(defaultFanout)]
        const writes = (sample.flushedBytes + sample.compactedBytes) / sample.inputBytes
        const point = sample.pointRunProbes / sample.pointQueries
        const range = sample.rangeRunProbes / sample.rangeQueries

        return `${label} wrote ${writes.toFixed(2)}× input bytes, searched ${point.toFixed(2)} runs per point lookup and ${range.toFixed(2)} per scan, retained ${sample.storedBytes.toLocaleString('en-US')} B.`
      }),
    ],
    figures: [
      {
        id: shape,
        plots: [
          {
            title: dominanceTitle(tiered, leveled),
            xLabel: 'Write amplification (bytes written per input byte)',
            yLabel: 'Runs searched per point lookup',
            series: paths,
            legend: false,
            notes: fanoutLabels(paths),
          },
        ],
      },
    ],
  }
}

export const demo: Demo = {
  title: 'LSM compaction',
  context: 'Compare bytes rewritten by three compaction policies and block lookups avoided by two membership filters.',
  build: () => {
    const policies = compare('update-heavy')
    const reads = pointLookupDemo()
    const overlap = overlapDemo()

    return {
      summary: [...policies.summary, ...reads.summary, ...overlap.summary],
      figures: [...policies.figures, ...reads.figures, ...overlap.figures],
    }
  },
  choices: [
    { label: 'Clustered and spread overwrites', build: overlapDemo },
    { label: 'Insert-only trace', build: () => compare('insert-only') },
    { label: 'Point lookups and filter build time', build: () => pointLookupDemo(true) },
  ],
}

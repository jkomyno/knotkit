export const RESULTS_URL: URL = new URL('./results.json', import.meta.url)

export interface Measurement {
  readonly median: number
  readonly low: number
  readonly high: number
}

export interface SizeResults {
  readonly fixture: string
  readonly vertexCount: number
  readonly edgeCount: number
  readonly karger: Measurement
  readonly kargerStein: Measurement
}

export interface BenchmarkResults {
  readonly command: string
  readonly machine: { readonly cpu: string; readonly os: string; readonly arch: string; readonly runtime: string }
  readonly statistic: string
  /** One full classic contraction over each disjoint-set layout, on the layout fixture. */
  readonly layouts: {
    readonly fixture: string
    readonly vertexCount: number
    readonly edgeCount: number
    readonly rows: Readonly<Record<string, Measurement>>
  }
  /** One classic trial over the default indexed layout and one Karger–Stein run, by fixture size. */
  readonly sizes: readonly SizeResults[]
}

export const LAYOUT_COLUMNS: readonly string[] = ['indexed', 'object', 'struct-of-arrays']

export function milliseconds(value: number): string {
  return String(Number(value.toPrecision(3)))
}

function spread({ low, high }: Measurement): string {
  return `${milliseconds(low)}–${milliseconds(high)}`
}

function markdownTable(header: readonly string[], body: readonly (readonly string[])[]): string {
  const widths = header.map((cell, column) => Math.max(cell.length, ...body.map((row) => row[column].length), 3))
  const line = (cells: readonly string[]): string =>
    `| ${cells.map((cell, column) => (column === 0 ? cell.padEnd(widths[column]) : cell.padStart(widths[column]))).join(' | ')} |`
  const rule = widths.map((width, column) => (column === 0 ? '-'.repeat(width) : `${'-'.repeat(width - 1)}:`))

  return [line(header), `| ${rule.join(' | ')} |`, ...body.map(line)].join('\n')
}

export function layoutSize(results: BenchmarkResults): SizeResults {
  const size = results.sizes.find(({ fixture }) => fixture === results.layouts.fixture)

  if (size === undefined) {
    throw new Error(`${results.layouts.fixture} has no size measurement`)
  }

  return size
}

export function layoutMeasurement(results: BenchmarkResults, layout: string): Measurement {
  const value = results.layouts.rows[layout]

  if (value === undefined) {
    throw new Error(`no ${layout} layout measurement`)
  }

  return value
}

/** The README's two benchmark tables, in README order. */
export function benchmarkTables(results: BenchmarkResults): readonly string[] {
  const { karger, kargerStein } = layoutSize(results)
  const fastest = Math.min(...LAYOUT_COLUMNS.map((layout) => layoutMeasurement(results, layout).median))

  return [
    markdownTable(
      ['Algorithm unit', 'Median (ms)', 'Round range (ms)'],
      [
        ['Classic Karger, one trial', milliseconds(karger.median), spread(karger)],
        ['Karger–Stein, one recursive run', milliseconds(kargerStein.median), spread(kargerStein)],
      ],
    ),
    markdownTable(
      ['Layout', 'Median (ms)', 'Round range (ms)'],
      LAYOUT_COLUMNS.map((layout) => {
        const value = layoutMeasurement(results, layout)
        const cell = milliseconds(value.median)

        return [`\`${layout}\``, value.median === fastest ? `**${cell}**` : cell, spread(value)]
      }),
    ),
  ]
}

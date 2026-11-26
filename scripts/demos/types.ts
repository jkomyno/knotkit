export type Scale = 'linear' | 'log'

export interface Tick {
  readonly value: number
  readonly label: string
}

export interface Series {
  readonly label: string
  readonly x: readonly number[]
  readonly y: readonly number[]
  readonly kind?: 'line' | 'step' | 'scatter' | 'bar'
  readonly colorIndex?: number
}

export interface Note {
  readonly x: number
  readonly y: number
  readonly text: string
  readonly placement?:
    | 'above'
    | 'below'
    | 'left'
    | 'right'
    | 'above-right'
    | 'above-left'
    | 'below-right'
    | 'below-left'
  readonly colorIndex?: number
  readonly leader?: boolean
}

export interface Reference {
  readonly axis: 'x' | 'y'
  readonly value: number
  readonly label?: string
  readonly labelPosition?: 'high' | 'low'
}

export interface Band {
  readonly label?: string
  readonly x: readonly number[]
  readonly lower: readonly number[]
  readonly upper: readonly number[]
  readonly colorIndex?: number
}

export interface Plot {
  readonly title: string
  readonly xLabel: string
  readonly yLabel: string
  readonly series: readonly Series[]
  readonly notes?: readonly Note[]
  readonly references?: readonly Reference[]
  readonly bands?: readonly Band[]
  readonly legend?: false
  readonly xScale?: Scale
  readonly yScale?: Scale
  readonly yLimits?: readonly [number, number]
  readonly xTicks?: readonly Tick[]
  readonly yTicks?: readonly Tick[]
  readonly aspect?: 'equal'
}

interface PlotFigure {
  readonly id: string
  readonly plots: readonly Plot[]
}

type ComparisonMetric =
  | {
      readonly title: string
      readonly unit: string
      readonly ticks: readonly number[]
      readonly scale?: 'log'
    }
  | {
      /** The table heading for the selected comparison point. */
      readonly title: string
      readonly plot: Plot
    }

export interface ComparisonValue {
  readonly value: number
  readonly label: string
}

export interface ComparisonFigure {
  readonly id: string
  readonly title?: string
  readonly highlight?: string
  readonly metrics: readonly [ComparisonMetric, ComparisonMetric]
  readonly rows: readonly {
    readonly method: string
    readonly values: readonly [ComparisonValue, ComparisonValue]
  }[]
}

export type Figure = PlotFigure | ComparisonFigure

export interface DemoResult {
  readonly summary: readonly string[]
  readonly figures: readonly Figure[]
}

/** A number the reader can change. `value` is the default the published figure uses. */
export interface RangeInput {
  readonly kind: 'range'
  readonly id: string
  readonly label: string
  readonly min: number
  readonly max: number
  readonly step: number
  readonly value: number
  /** `power-of-two`: the control moves the exponent, so each step doubles the value. */
  readonly scale?: 'linear' | 'power-of-two'
}

/** One of a fixed set of values. `value` is the default the published figure uses. */
export interface SelectInput {
  readonly kind: 'select'
  readonly id: string
  readonly label: string
  readonly options: readonly { readonly value: string; readonly label: string }[]
  readonly value: string
}

export type DemoInput = RangeInput | SelectInput

/** Values for a demo's inputs, keyed by input id. A missing or invalid value falls back to the input's default. */
export type DemoValues = Readonly<Record<string, number | string>>

/** The value of a range input, snapped to its step and clamped to its bounds. */
export function readRange(input: RangeInput, values?: DemoValues): number {
  const raw = Number(values?.[input.id] ?? input.value)

  if (!Number.isFinite(raw)) {
    return input.value
  }

  if (input.scale === 'power-of-two') {
    const exponent = Math.round(Math.log2(Math.max(raw, input.min)))

    return Math.min(input.max, Math.max(input.min, 2 ** exponent))
  }

  const stepped = input.min + Math.round((raw - input.min) / input.step) * input.step

  return Math.min(input.max, Math.max(input.min, Number(stepped.toPrecision(12))))
}

/** The value of a select input, or its default when the value is not one of its options. */
export function readSelect(input: SelectInput, values?: DemoValues): string {
  const raw = String(values?.[input.id] ?? input.value)

  return input.options.some(({ value }) => value === raw) ? raw : input.value
}

export interface Demo {
  readonly title: string
  readonly context: string
  /** Controls the docs site renders above the figure. `build` without values must equal `build` with every default. */
  readonly inputs?: readonly DemoInput[]
  readonly build: (values?: DemoValues) => DemoResult | Promise<DemoResult>
  readonly choices?: readonly {
    readonly label: string
    readonly build: () => DemoResult | Promise<DemoResult>
  }[]
}

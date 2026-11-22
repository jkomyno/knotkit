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

export interface Demo {
  readonly title: string
  readonly context: string
  readonly build: () => DemoResult | Promise<DemoResult>
  readonly choices?: readonly {
    readonly label: string
    readonly build: () => DemoResult | Promise<DemoResult>
  }[]
}

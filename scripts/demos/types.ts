export interface Series {
  readonly label: string
  readonly x: readonly number[]
  readonly y: readonly number[]
  readonly kind?: 'line' | 'step' | 'scatter' | 'bar'
  readonly colorIndex?: number
}

export interface Plot {
  readonly title: string
  readonly xLabel: string
  readonly yLabel: string
  readonly series: readonly Series[]
  readonly legend?: false
  readonly xScale?: 'linear' | 'log'
  readonly yScale?: 'linear' | 'log'
  readonly yLimits?: readonly [number, number]
  readonly xTicks?: readonly { readonly value: number; readonly label: string }[]
}

export interface PlotFigure {
  readonly id: string
  readonly plots: readonly Plot[]
}

export type ComparisonMetric =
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

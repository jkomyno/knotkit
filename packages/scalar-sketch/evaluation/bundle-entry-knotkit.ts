import * as scalarSketch from '@knotkit/scalar-sketch'
import * as scalarSketchWire from '@knotkit/scalar-sketch/wire'

Object.assign(globalThis, { __knotkitScalarSketchEvaluationBundle: { ...scalarSketch, ...scalarSketchWire } })

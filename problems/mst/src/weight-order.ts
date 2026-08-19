import { type Order, numberOrder } from '@knotkit/heap'

/**
 * The ordering both solvers compare edge weights under.
 *
 * Isolated in its own module so the algorithm bodies name no knotkit
 * implementation at all — `prim.ts` and `kruskal.ts` import contracts and
 * this one value, and nothing else from `@knotkit/*`.
 *
 * `numberOrder` is total over every double, `NaN` included, which matters
 * because eager Prim seeds unreached vertices at `Infinity`. No weight can be
 * `NaN`: the parser rejects any token that is not an integer.
 */
export const weightOrder: Order<number> = numberOrder

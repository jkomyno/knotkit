/**
 * One row of a layout sweep: a `kind` and the factory that produces it.
 *
 * The tuple shape, not an object, so `describe.each(L)('%s', (kind, create) =>
 * …)` destructures it directly and the test name is the same `kind` value the
 * structure reports.
 */
export type LayoutRow<Kind extends string, Factory> = readonly [kind: Kind, factory: Factory]

/** Every row of a layout sweep, in the order the package's `*_KINDS` array declares. */
export type LayoutRows<Kind extends string, Factory> = ReadonlyArray<LayoutRow<Kind, Factory>>

/**
 * Derive a sweep from a package's own `*_KINDS` array and `__*_LAYOUTS` table.
 *
 * Sweeping through the package's tables rather than a literal list is what
 * enrolls a new layout in every property suite, conformance suite, and
 * benchmark at once: the table cannot construct a variant the enum does not
 * name, and the enum cannot name one the table cannot construct, so a test that
 * iterates this result covers the closed set by construction.
 *
 * The precondition is the type: `Kinds` and `Layouts` must agree, so a table
 * missing an entry fails to typecheck at the call site. From untyped
 * JavaScript the row for a missing kind carries `undefined`; this helper does
 * not validate, because a test harness that throws would trade a clear failure
 * in the sweep for a failure in the harness.
 *
 * @param kinds - A frozen `*_KINDS` array.
 * @param layouts - The matching `__*_LAYOUTS` record.
 *
 * @example
 * ```ts
 * import { layoutRows } from 'knotkit/testing'
 * import { SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS } from 'knotkit/trie'
 *
 * describe.each(layoutRows(SEGMENTED_TRIE_KINDS, __SEGMENTED_TRIE_LAYOUTS))('%s', (kind, create) => {
 *   it('round-trips through binary', () => {
 *     // `create` is the factory for `kind`
 *   })
 * })
 * ```
 */
export function layoutRows<
  const Kinds extends readonly string[],
  Layouts extends Readonly<Record<Kinds[number], unknown>>,
>(kinds: Kinds, layouts: Layouts): LayoutRows<Kinds[number], Layouts[Kinds[number]]> {
  return Object.freeze(kinds.map((kind) => [kind, layouts[kind as Kinds[number]]] as const))
}

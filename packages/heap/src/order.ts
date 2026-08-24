/**
 * A total ordering on values of type `A`: a negative number when `self < that`,
 * `0` when they are equivalent, and a positive number when `self > that`.
 * Inspired by
 * {@link https://effect-ts.github.io/effect/effect/Order.ts.html Effect's Order}.
 *
 * The type parameter is contravariant: an `Order<Supertype>` is usable wherever
 * an `Order<Subtype>` is expected (it only reads its arguments), never the
 * other way around.
 */
export type Order<in A> = (self: A, that: A) => number

/**
 * Build an {@link Order} from a comparison function.
 *
 * Short-circuits on referential equality: when `self === that` the result is
 * `0` and `compare` is never invoked. Referential equality does not cover
 * `NaN` (`NaN !== NaN`), so an order that must treat `NaN` as equal to
 * itself — like {@link numberOrder} — handles that inside its comparison
 * function.
 */
export function makeOrder<A>(compare: (self: A, that: A) => number): Order<A> {
  return (self, that) => (self === that ? 0 : compare(self, that))
}

/**
 * Reverse an ordering: every nonzero result flips sign, `0` stays `0`. Turns
 * a min-comparator into a max-comparator and vice versa.
 */
export function reverseOrder<A>(order: Order<A>): Order<A> {
  return makeOrder((self, that) => order(that, self))
}

/**
 * Derive an `Order<B>` from an `Order<A>` by mapping each `B` to an `A` with
 * `f` before comparing.
 *
 * @example
 * ```ts
 * const byAge = mapInputOrder(numberOrder, (user: { age: number }) => user.age)
 * ```
 */
export function mapInputOrder<A, B>(order: Order<A>, f: (b: B) => A): Order<B> {
  return makeOrder((self, that) => order(f(self), f(that)))
}

/**
 * A total order on `number`.
 *
 * `NaN` is totally ordered as greater than every other number and equal
 * only to itself; `0` equals `-0`. Making the order total, rather than
 * returning `0` for every `NaN` comparison the way `<`/`>` do, is what lets
 * heaps containing `NaN` keep a coherent invariant: with the partial rule,
 * `NaN` would compare equal to both `1` and `3` while `1 < 3`, and a sift
 * could strand a smaller number behind it. `NaN` therefore drains last
 * from a min heap and first from a max heap.
 *
 * Under this order `-Infinity` is the least element and `NaN` the greatest,
 * so the full chain reads `-Infinity < -0 = 0 < 1 < Infinity < NaN`.
 */
export const numberOrder: Order<number> = makeOrder((self, that) => {
  // `makeOrder`'s referential-equality short-circuit never fires for `NaN`,
  // so these branches are the only place `NaN` equality is decided.
  if (Number.isNaN(self)) {
    return Number.isNaN(that) ? 0 : 1
  }

  if (Number.isNaN(that)) {
    return -1
  }

  return self < that ? -1 : self > that ? 1 : 0
})

/**
 * A lexicographic order on `string` by UTF-16 code unit, which is exactly
 * what JavaScript's `<` and `>` operators compare. Code points above the
 * BMP therefore order by their surrogate pairs, and combining marks compare
 * independently of the characters they modify.
 */
export const stringOrder: Order<string> = makeOrder((self, that) => (self < that ? -1 : self > that ? 1 : 0))

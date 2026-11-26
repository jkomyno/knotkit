/*
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 *
 * Developed at SunSoft, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this software is freely
 * granted, provided that this notice is preserved.
 */
import { polynomial } from './polynomial'

// Positive-argument approximations from fdlibm e_lgamma_r.c.
// https://netlib.org/fdlibm/e_lgamma_r.c
const NEAR_TWO_EVEN = [
  0.07721566490153287, 0.06735230105312927, 0.007385550860814029, 0.0011927076318336207, 0.00022086279071390839,
  0.000025214456545125733,
]
const NEAR_TWO_ODD = [
  0.3224670334241136, 0.020580808432516733, 0.0028905138367341563, 0.0005100697921535113, 0.00010801156724758394,
  0.000044864094961891516,
]
const AT_MINIMUM = [
  0.48383612272381005, -0.1475877229945939, 0.06462494023913339, -0.032788541075985965, 0.01797067508118204,
  -0.010314224129834144, 0.006100538702462913, -0.0036845201678113826, 0.0022596478090061247, -0.0014034646998923284,
  0.000881081882437654, -0.0005385953053567405, 0.00031563207090362595, -0.00031275416837512086, 0.0003355291926355191,
]
const NEAR_ONE_NUMERATOR = [
  -0.07721566490153287, 0.6328270640250934, 1.4549225013723477, 0.9777175279633727, 0.22896372806469245,
  0.013381091853678766,
]
const NEAR_ONE_DENOMINATOR = [
  1, 2.4559779371304113, 2.128489763798934, 0.7692851504566728, 0.10422264559336913, 0.003217092422824239,
]
const NEAR_TWO_NUMERATOR = [
  -0.07721566490153287, 0.21498241596060885, 0.325778796408931, 0.14635047265246445, 0.02664227030336386,
  0.0018402845140733772, 0.00003194753265841009,
]
const NEAR_TWO_DENOMINATOR = [
  1, 1.3920053346762105, 0.7219355475671381, 0.17193386563280308, 0.01864591917156529, 0.0007779424963818936,
  0.000007326684307446256,
]
const STIRLING_COEFFICIENTS = [
  0.08333333333333297, -0.0027777777772877554, 0.0007936505586430196, -0.00059518755745034, 0.0008363399189962821,
  -0.0016309293409657527,
]

const MINIMUM = 1.4616321449683622
const VALUE_AT_MINIMUM = -0.12148629053584961
// fdlibm e_lgamma_r.c w0: ln √(2π) − 1/2 correctly rounded; LOG_SQRT_TWO_PI − 0.5 is one ULP higher.
const STIRLING_OFFSET = 0.4189385332046727

function nearOne(offset: number): number {
  return offset * (polynomial(NEAR_ONE_NUMERATOR, offset) / polynomial(NEAR_ONE_DENOMINATOR, offset) - 0.5)
}

/** log Γ(1 + x), keeping the offset exact when x is close to zero. */
export function logGammaOnePlus(x: number): number {
  return x >= -0.1 && x <= 0.23 ? nearOne(x) : logGamma(1 + x)
}

/** Natural logarithm of the gamma function for positive arguments. */
export function logGamma(x: number): number {
  if (x === 0 || x === Infinity) {
    return Infinity
  }

  if (x < 2 ** -70) {
    return -Math.log(x)
  }

  if (x < 2) {
    // Reduce by the recurrence on the low side, retaining the offset without adding one.
    const reduce = x < 0.9
    const offset = reduce ? -Math.log(x) : 0
    const distanceFromOne = reduce ? x : x - 1

    if (distanceFromOne < 0.23164) {
      return offset + nearOne(distanceFromOne)
    }

    if (distanceFromOne < 0.73163) {
      const y = reduce ? x - (MINIMUM - 1) : x - MINIMUM

      return offset + (VALUE_AT_MINIMUM + y * y * polynomial(AT_MINIMUM, y))
    }

    const y = reduce ? 1 - x : 2 - x
    const square = y * y

    return offset + (y * (polynomial(NEAR_TWO_EVEN, square) - 0.5) + square * polynomial(NEAR_TWO_ODD, square))
  }

  if (x < 8) {
    const integer = Math.floor(x)
    const y = x - integer
    const atTwo = y * (0.5 + polynomial(NEAR_TWO_NUMERATOR, y) / polynomial(NEAR_TWO_DENOMINATOR, y))

    let product = 1

    for (let n = 2; n < integer; n += 1) {
      product *= y + n
    }

    return atTwo + Math.log(product)
  }

  const inverse = 1 / x

  return (
    (x - 0.5) * (Math.log(x) - 1) + (STIRLING_OFFSET + inverse * polynomial(STIRLING_COEFFICIENTS, inverse * inverse))
  )
}

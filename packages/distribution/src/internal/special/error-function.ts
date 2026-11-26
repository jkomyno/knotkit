/*
 * Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
 *
 * Developed at SunSoft, a Sun Microsystems, Inc. business.
 * Permission to use, copy, modify, and distribute this software is freely
 * granted, provided that this notice is preserved.
 */
import { polynomial } from './polynomial'

// Coefficients from fdlibm s_erf.c.
// https://netlib.org/fdlibm/s_erf.c
const SMALL_NUMERATOR = [
  0.12837916709551256, -0.3250421072470015, -0.02848174957559851, -0.005770270296489442, -0.000023763016656650163,
]
const SMALL_DENOMINATOR = [
  1, 0.39791722395915535, 0.0650222499887673, 0.005081306281875766, 0.00013249473800432164, -0.000003960228278775368,
]
const NEAR_ONE_NUMERATOR = [
  -0.0023621185607526594, 0.41485611868374833, -0.3722078760357013, 0.31834661990116175, -0.11089469428239668,
  0.035478304325618236, -0.002166375594868791,
]
const NEAR_ONE_DENOMINATOR = [
  1, 0.10642088040084423, 0.540397917702171, 0.07182865441419627, 0.12617121980876164, 0.01363708391202905,
  0.011984499846799107,
]
const MIDDLE_NUMERATOR = [
  -0.009864944034847148, -0.6938585727071818, -10.558626225323291, -62.375332450326006, -162.39666946257347,
  -184.60509290671104, -81.2874355063066, -9.814329344169145,
]
const MIDDLE_DENOMINATOR = [
  1, 19.651271667439257, 137.65775414351904, 434.56587747522923, 645.3872717332679, 429.00814002756783,
  108.63500554177944, 6.570249770319282, -0.0604244152148581,
]
const TAIL_NUMERATOR = [
  -0.0098649429247001, -0.799283237680523, -17.757954917754752, -160.63638485582192, -637.5664433683896,
  -1025.0951316110772, -483.5191916086514,
]
const TAIL_DENOMINATOR = [
  1, 30.33806074348246, 325.7925129965739, 1536.729586084437, 3199.8582195085955, 2553.0504064331644,
  474.52854120695537, -22.44095244658582,
]

const AT_ONE = 0.8450629115104675

function tail(x: number, exponentArgument: number, exponentScale: number): number {
  if (x >= 28) {
    return 0
  }

  const inverseSquare = 1 / (x * x)
  const ratio =
    x < 1 / 0.35
      ? polynomial(MIDDLE_NUMERATOR, inverseSquare) / polynomial(MIDDLE_DENOMINATOR, inverseSquare)
      : polynomial(TAIL_NUMERATOR, inverseSquare) / polynomial(TAIL_DENOMINATOR, inverseSquare)
  // The high part has at most 26 significant bits here, so its square is exact.
  // Splitting the exponent keeps the square's rounding error out of the small tail.
  const high = Math.trunc(exponentArgument * 2 ** 20) / 2 ** 20
  const correction = (high - exponentArgument) * (high + exponentArgument) * exponentScale

  return (Math.exp(-high * high * exponentScale - 0.5625) * Math.exp(correction + ratio)) / x
}

/** Complementary error function, including its small positive tail. */
export function erfc(x: number): number {
  const magnitude = Math.abs(x)

  if (magnitude < 0.84375) {
    const square = x * x
    const correction = polynomial(SMALL_NUMERATOR, square) / polynomial(SMALL_DENOMINATOR, square)

    return x < 0.25 ? 1 - (x + x * correction) : 0.5 - (x - 0.5 + x * correction)
  }

  if (magnitude < 1.25) {
    const offset = magnitude - 1
    const correction = polynomial(NEAR_ONE_NUMERATOR, offset) / polynomial(NEAR_ONE_DENOMINATOR, offset)

    return x >= 0 ? 1 - AT_ONE - correction : 1 + AT_ONE + correction
  }

  const small = tail(magnitude, magnitude, 1)

  return x >= 0 ? small : 2 - small
}

/** Upper tail of the standard normal, evaluated at full precision in its exponential factor. */
export function standardNormalUpper(x: number): number {
  const positive = Math.abs(x)
  const argument = positive / Math.SQRT2
  const small = 0.5 * (argument < 1.25 ? erfc(argument) : tail(argument, positive, 0.5))

  return x >= 0 ? small : 1 - small
}

/** Lower tail of the standard normal. */
export function standardNormalLower(x: number): number {
  return standardNormalUpper(-x)
}

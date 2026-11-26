export interface Admission {
  readonly at: number
  readonly weight: number
}

export function weightInWindow(admissions: readonly Admission[], end: number, windowDuration: number): number {
  const start = end - windowDuration

  let weight = 0

  for (const admission of admissions) {
    if (admission.at > start && admission.at <= end) {
      weight += admission.weight
    }
  }

  return weight
}

export function mostWeightInWindow(admissions: readonly Admission[], windowDuration: number): number {
  let most = 0

  for (const admission of admissions) {
    const weight = weightInWindow(admissions, admission.at, windowDuration)

    if (weight > most) {
      most = weight
    }
  }

  return most
}

export function weightInGridWindow(admissions: readonly Admission[], start: number, windowDuration: number): number {
  let weight = 0

  for (const admission of admissions) {
    if (admission.at >= start && admission.at < start + windowDuration) {
      weight += admission.weight
    }
  }

  return weight
}

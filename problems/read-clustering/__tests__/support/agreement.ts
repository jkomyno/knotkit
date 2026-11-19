/** Agreement between a predicted clustering and the true labels, as isONclust's benchmark reports it. */
export interface Agreement {
  readonly clusterCount: number
  readonly homogeneity: number
  readonly completeness: number
  readonly vMeasure: number
  readonly adjustedRand: number
  readonly largestCluster: number
}

function entropy(counts: Iterable<number>, total: number): number {
  let sum = 0
  for (const count of counts) {
    if (count > 0) {
      sum -= (count / total) * Math.log(count / total)
    }
  }
  return sum
}

function pairs(count: number): number {
  return (count * (count - 1)) / 2
}

/** Homogeneity, completeness, and V-measure (Rosenberg and Hirschberg, 2007), and the adjusted Rand index. */
export function agreement(predicted: ArrayLike<number>, truth: ArrayLike<number>): Agreement {
  const total = predicted.length
  const joint = new Map<string, number>()
  const byCluster = new Map<number, number>()
  const byLabel = new Map<number, number>()
  for (let i = 0; i < total; i += 1) {
    const key = `${predicted[i]}:${truth[i]}`
    joint.set(key, (joint.get(key) ?? 0) + 1)
    byCluster.set(predicted[i], (byCluster.get(predicted[i]) ?? 0) + 1)
    byLabel.set(truth[i], (byLabel.get(truth[i]) ?? 0) + 1)
  }

  const clusterEntropy = entropy(byCluster.values(), total)
  const labelEntropy = entropy(byLabel.values(), total)
  let labelGivenCluster = 0
  let clusterGivenLabel = 0
  for (const [key, count] of joint) {
    const [cluster, label] = key.split(':').map(Number)
    labelGivenCluster -= (count / total) * Math.log(count / byCluster.get(cluster)!)
    clusterGivenLabel -= (count / total) * Math.log(count / byLabel.get(label)!)
  }
  const homogeneity = labelEntropy === 0 ? 1 : 1 - labelGivenCluster / labelEntropy
  const completeness = clusterEntropy === 0 ? 1 : 1 - clusterGivenLabel / clusterEntropy
  const vMeasure =
    homogeneity + completeness === 0 ? 0 : (2 * homogeneity * completeness) / (homogeneity + completeness)

  let index = 0
  for (const count of joint.values()) {
    index += pairs(count)
  }
  let clusterPairs = 0
  for (const count of byCluster.values()) {
    clusterPairs += pairs(count)
  }
  let labelPairs = 0
  for (const count of byLabel.values()) {
    labelPairs += pairs(count)
  }
  const expected = (clusterPairs * labelPairs) / pairs(total)
  const maximum = (clusterPairs + labelPairs) / 2
  const adjustedRand = maximum === expected ? 1 : (index - expected) / (maximum - expected)

  return {
    clusterCount: byCluster.size,
    homogeneity,
    completeness,
    vMeasure,
    adjustedRand,
    largestCluster: Math.max(...byCluster.values()),
  }
}

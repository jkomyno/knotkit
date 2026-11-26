import type { Demo, Plot } from '../../scripts/demos/types'
import { countDeliveries, prepareReplaySource, replay } from './src'

const cap = 8n
const scope = { snapshotId: 'four-events', topicCount: 2, rangeCount: 2 }
const examples = [
  { title: 'Most subscriptions on orders', short: 'Orders-heavy', topics: [0, 0, 0, 1] },
  { title: 'Most subscriptions on refunds', short: 'Refunds-heavy', topics: [0, 1, 1, 1] },
]
const methods = ['Global bound', 'Topic bounds', 'Exact count']

export const demo: Demo = {
  title: 'Notification replay',
  context: 'Check how many webhook deliveries a replay can create before sending them.',
  build: () => {
    const events = prepareReplaySource(scope, [0, 0, 0, 1])
    const summary = [`Four events and four subscriptions. Delivery cap is ${cap}.`]
    const plots: Plot[] = []

    for (const { title, short, topics } of examples) {
      const subscriptions = prepareReplaySource(scope, topics)
      const result = replay(events, subscriptions, cap)
      const exact = result.exactCount ?? countDeliveries(events, subscriptions)
      const decision = result.deliveries === undefined ? 'rejected' : 'approved'
      const evidence = result.exactCount === undefined ? 'from topic summaries' : 'after counting'

      summary.push(`${title} gives ${exact} deliveries, ${decision} ${evidence}.`)

      const global = Number(result.plan.l2Bound)
      const topic = Number(result.plan.upperBound)
      const counted = result.exactCount === undefined ? undefined : Number(result.exactCount)
      const deciding = counted ?? topic

      plots.push({
        title:
          counted === undefined
            ? `${short}: bound ${topic} ≤ cap ${cap} approves without a count`
            : `${short}: bound ${topic} > cap ${cap}; exact count ${counted} rejects`,
        xLabel: 'Counting method',
        yLabel: 'Deliveries',
        legend: false,
        yTicks: [...new Set([0, global, topic, deciding, Number(cap)])]
          .toSorted((left, right) => left - right)
          .map((value) => ({ value, label: value === Number(cap) ? `cap ${cap}` : String(value) })),
        xTicks: methods.map((label, value) => ({ label, value })),
        references: [{ axis: 'y', value: Number(cap) }],
        notes: counted === undefined ? [{ x: 2, y: 0, text: 'not needed', placement: 'above' }] : [],
        series: [
          {
            label: 'Not decisive',
            kind: 'bar',
            colorIndex: 5,
            x: counted === undefined ? [0] : [0, 1],
            y: counted === undefined ? [global] : [global, topic],
          },
          {
            label: 'Decides the replay',
            kind: 'bar',
            colorIndex: 0,
            x: counted === undefined ? [1, 2] : [2],
            y: counted === undefined ? [deciding, 0] : [deciding],
          },
        ],
      })
    }

    return { summary, figures: [{ id: 'delivery-cap', plots }] }
  },
}

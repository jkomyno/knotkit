import type { Demo, Plot } from '../../scripts/demos/types'
import { countDeliveries, prepareReplaySource, replay } from './src'

const cap = 8n
const scope = { snapshotId: 'four-events', topicCount: 2, rangeCount: 2 }
const examples = [
  { title: 'Most subscriptions on orders', topics: [0, 0, 0, 1] },
  { title: 'Most subscriptions on refunds', topics: [0, 1, 1, 1] },
]

export const demo: Demo = {
  title: 'Notification replay',
  context: 'Check how many webhook deliveries a replay can create before sending them.',
  build: () => {
    const events = prepareReplaySource(scope, [0, 0, 0, 1])
    const summary = [`Four events and four subscriptions. Delivery cap is ${cap}.`]
    const plots: Plot[] = []

    for (const { title, topics } of examples) {
      const subscriptions = prepareReplaySource(scope, topics)
      const result = replay(events, subscriptions, cap)
      const exact = result.exactCount ?? countDeliveries(events, subscriptions)
      const decision = result.deliveries === undefined ? 'rejected' : 'approved'
      const evidence = result.exactCount === undefined ? 'from topic summaries' : 'after counting'
      summary.push(`${title} gives ${exact} deliveries, ${decision} ${evidence}.`)
      plots.push({
        title,
        xLabel: 'Counting method',
        yLabel: 'Deliveries',
        yLimits: [0, 14],
        xTicks: ['Global bound', 'Topic bounds', 'Exact count'].map((label, value) => ({ label, value })),
        series: [
          {
            label: 'Bound or count',
            kind: 'bar',
            x: [0, 1, 2],
            y: [Number(result.plan.l2Bound), Number(result.plan.upperBound), Number(exact)],
          },
          { label: 'Delivery cap', x: [-0.35, 2.35], y: [Number(cap), Number(cap)] },
        ],
      })
    }

    return { summary, figures: [{ id: 'delivery-cap', plots }] }
  },
}

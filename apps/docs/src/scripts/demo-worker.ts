/// <reference lib="webworker" />
/**
 * Re-renders a demo off the main thread, so dragging a slider never blocks
 * scrolling or input. Each request carries an id; the page keeps the latest.
 */
import { renderDemo } from '../lib/demo-figures'

interface Request {
  readonly id: number
  readonly module: string
  readonly values?: Readonly<Record<string, number | string>>
  readonly choice?: number
}

function reply(message: unknown): void {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage has no target origin
  self.postMessage(message)
}

self.addEventListener('message', (event: MessageEvent<Request>) => {
  const { id, module, values, choice } = event.data

  renderDemo(module, values, choice).then(
    (rendered) => reply({ id, rendered }),
    (error: unknown) => reply({ id, error: String(error) }),
  )
})

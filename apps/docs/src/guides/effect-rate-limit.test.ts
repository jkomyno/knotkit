import { expect, test } from 'bun:test'
import { Effect } from 'effect'
import { rateLimitedHandler } from './effect-rate-limit'

test('spends the budget when the Effect runs and skips the handler for rejected requests', () => {
  let calls = 0
  const handler = rateLimitedHandler(
    () =>
      Effect.sync(() => {
        calls += 1
        return new Response()
      }),
    () => 0,
  )
  const request = handler('client-a')

  expect(calls).toBe(0)
  expect([0, 1, 2].map(() => Effect.runSync(request).status)).toEqual([200, 200, 200])
  const denied = Effect.runSync(request)

  expect(denied.status).toBe(429)
  expect(denied.headers.get('Retry-After')).toBe('5')
  expect(calls).toBe(3)
})

test('keeps separate client budgets and rounds the retry delay up to a whole second', () => {
  let now = 0
  const handler = rateLimitedHandler(
    () => Effect.succeed(new Response()),
    () => now,
  )

  for (let request = 0; request < 3; request += 1) {
    Effect.runSync(handler('client-a'))
  }

  now = 4_201

  const denied = Effect.runSync(handler('client-a'))

  expect(denied.status).toBe(429)
  expect(denied.headers.get('Retry-After')).toBe('1')
  expect(Effect.runSync(handler('client-b')).status).toBe(200)
  now = 5_000
  expect(Effect.runSync(handler('client-a')).status).toBe(200)
})

test('keeps application failures in the handler’s typed error channel', () => {
  const failure = { kind: 'database-unavailable' } as const
  const handler = rateLimitedHandler(
    () => Effect.fail(failure),
    () => 0,
  )

  expect(Effect.runSync(Effect.flip(handler('client-a')))).toBe(failure)
})

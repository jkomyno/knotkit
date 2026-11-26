export interface DequeModel {
  readonly items: number[]
  readonly capacity: number
}

export type DequeCommand =
  | { readonly op: 'pushBack' | 'pushFront'; readonly value: number }
  | { readonly op: 'popBack' | 'popFront' | 'peekBack' | 'peekFront' | 'clear' }
  | { readonly op: 'at'; readonly index: number }

export type Outcome = { readonly value: number | undefined } | { readonly code: string }

export function dequeModel(capacity: number): DequeModel {
  return { items: [], capacity }
}

export function applyToModel(model: DequeModel, command: DequeCommand): Outcome {
  const { items, capacity } = model

  switch (command.op) {
    case 'pushBack': {
      const evicted = items.length === capacity ? items.shift() : undefined

      items.push(command.value)
      return { value: evicted }
    }
    case 'pushFront': {
      const evicted = items.length === capacity ? items.pop() : undefined

      items.unshift(command.value)
      return { value: evicted }
    }
    case 'popBack':
      return items.length === 0 ? { code: 'EMPTY' } : { value: items.pop() }
    case 'popFront':
      return items.length === 0 ? { code: 'EMPTY' } : { value: items.shift() }
    case 'peekBack':
      return items.length === 0 ? { code: 'EMPTY' } : { value: items.at(-1) }
    case 'peekFront':
      return items.length === 0 ? { code: 'EMPTY' } : { value: items[0] }
    case 'at': {
      const { index } = command
      const inRange = Number.isInteger(index) && index >= -items.length && index < items.length

      return inRange ? { value: items.at(index) } : { code: 'INVALID_INDEX' }
    }
    case 'clear':
      items.length = 0
      return { value: undefined }
  }
}

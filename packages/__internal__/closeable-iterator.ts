// ES2024 exposes the shared iterator prototype through its built-in iterators.
// Inheriting it also preserves iterator helpers on runtimes which provide them.
const iteratorPrototype = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()))

/** Supply generator-style closing to cursors that implement their own traversal. */
export abstract class CloseableIterator<A> implements IterableIterator<A> {
  abstract next(): IteratorResult<A>
  protected abstract close(): void

  return(value?: unknown): IteratorReturnResult<unknown> {
    this.close()
    return { done: true, value }
  }

  throw(error?: unknown): never {
    this.close()
    throw error
  }

  [Symbol.iterator](): IterableIterator<A> {
    return this
  }
}
Object.setPrototypeOf(CloseableIterator.prototype, iteratorPrototype)

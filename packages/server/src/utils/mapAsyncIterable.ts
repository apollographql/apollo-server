// Like graphql-js's internal `mapAsyncIterable` (which it does not export):
// returns an async generator of `iterable`'s values passed through `fn`, one
// at a time. It closes `iterable` when it finishes, when `fn` throws, or when
// the consumer calls `return()`, `throw()`, or `[Symbol.asyncDispose]()` on
// it.
//
// This is a hand-written object rather than an `async function*` so that
// closing it reaches `iterable` even if `next()` was never called; calling
// `return()` on an async generator that hasn't started doesn't run its body
// at all, so nothing would close `iterable`.
export function mapAsyncIterable<T, U>(
  iterable: AsyncIterable<T>,
  fn: (value: T) => Promise<U>,
): AsyncGenerator<U, void, void> {
  const iterator = iterable[Symbol.asyncIterator]();
  const mapped: AsyncGenerator<U, void, void> = {
    [Symbol.asyncIterator]: () => mapped,
    [Symbol.asyncDispose]: () => mapped.return().then(() => undefined),
    async next() {
      const result = await iterator.next();
      if (result.done) {
        return result;
      }
      let value: U;
      try {
        value = await fn(result.value);
      } catch (error) {
        // Nobody reads past a failed mapping (a `for await` doesn't call
        // `return()` when `next()` rejects), so close the source here: that is
        // what lets `@stream` sources and deferred work clean up. The mapping
        // error is the one to report, so a failure to close is ignored.
        await iterator.return?.().catch(() => {});
        throw error;
      }
      return { done: false, value };
    },
    async return() {
      await iterator.return?.();
      return { done: true, value: undefined };
    },
    async throw(error: unknown) {
      await iterator.return?.();
      throw error;
    },
  };
  return mapped;
}

// The parts of an incremental delivery payload that this module looks at:
// which deferred fragments and streams became pending and which completed.
export interface IncrementalPayloadLike {
  hasNext: boolean;
  pending?: ReadonlyArray<{ id: string }>;
  completed?: ReadonlyArray<{ id: string }>;
}

// Wraps the subsequent results of an incremental response so that the
// response still ends properly if the request's signal is aborted after the
// initial result has been sent. graphql-js then rejects the next read with the
// signal's reason; rather than letting that escape to the integration and cut
// the response off, this closes the source and yields one final payload, built
// by `finalPayload` from the ids of the deferred fragments and streams that
// are still pending at that point (those from the initial result's `pending`
// plus any announced since, minus those completed). After that payload the
// iterator is done. A rejection while the signal is not aborted is passed
// through unchanged.
//
// This is a hand-written object rather than an `async function*` for the same
// reason as mapAsyncIterable: `return()` must reach the source even when
// `next()` was never called.
export function completePendingOnAbort<T extends IncrementalPayloadLike>(
  results: AsyncGenerator<T, void, void>,
  initiallyPending: ReadonlyArray<{ id: string }>,
  signal: AbortSignal,
  finalPayload: (pendingIds: ReadonlyArray<string>) => Promise<T>,
): AsyncGenerator<T, void, void> {
  const pending = new Set(initiallyPending.map(({ id }) => id));
  let done = false;
  const wrapped: AsyncGenerator<T, void, void> = {
    [Symbol.asyncIterator]: () => wrapped,
    [Symbol.asyncDispose]: () => wrapped.return().then(() => undefined),
    async next() {
      if (done) {
        return { done: true, value: undefined };
      }
      let result;
      try {
        result = await results.next();
      } catch (error) {
        if (!signal.aborted) {
          throw error;
        }
        done = true;
        // graphql-js has stopped execution, but closing the iterator is what
        // lets @stream sources run their cleanup.
        await results.return().catch(() => {});
        return { done: false, value: await finalPayload([...pending]) };
      }
      if (result.done) {
        done = true;
      } else {
        for (const { id } of result.value.pending ?? []) {
          pending.add(id);
        }
        for (const { id } of result.value.completed ?? []) {
          pending.delete(id);
        }
      }
      return result;
    },
    return: () => results.return(),
    throw: (error) => results.throw(error),
  };
  return wrapped;
}

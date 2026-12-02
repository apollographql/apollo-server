import { describe, expect, it } from '@jest/globals';
import {
  completePendingOnAbort,
  type IncrementalPayloadLike,
} from '../../utils/completePendingOnAbort.js';

// A source that yields the given payloads, and whose read at index `failAt`
// rejects with `failure` instead, the way graphql-js's subsequent results
// reject with the signal's reason after an abort. Records whether it was
// closed.
function makeSource(
  payloads: IncrementalPayloadLike[],
  { failAt, failure }: { failAt?: number; failure?: unknown } = {},
) {
  const state = { returned: false };
  let i = 0;
  const source: AsyncGenerator<IncrementalPayloadLike, void, void> = {
    [Symbol.asyncIterator]: () => source,
    [Symbol.asyncDispose]: async () => {
      state.returned = true;
    },
    async next() {
      if (i === failAt) {
        throw failure;
      }
      if (i >= payloads.length) {
        return { done: true, value: undefined };
      }
      return { done: false, value: payloads[i++] };
    },
    async return() {
      state.returned = true;
      return { done: true, value: undefined };
    },
    async throw(error: unknown) {
      state.returned = true;
      throw error;
    },
  };
  return { source, state };
}

const finalPayload = async (pendingIds: ReadonlyArray<string>) => ({
  hasNext: false,
  completed: pendingIds.map((id) => ({ id, aborted: true })),
});

describe('completePendingOnAbort', () => {
  it('passes payloads through when nothing is aborted', async () => {
    const payloads = [
      { hasNext: true, completed: [{ id: '0' }] },
      { hasNext: false, completed: [{ id: '1' }] },
    ];
    const { source } = makeSource(payloads);
    const wrapped = completePendingOnAbort(
      source,
      [{ id: '0' }, { id: '1' }],
      new AbortController().signal,
      finalPayload,
    );
    const seen = [];
    for await (const payload of wrapped) {
      seen.push(payload);
    }
    expect(seen).toEqual(payloads);
    expect(await wrapped.next()).toEqual({ done: true, value: undefined });
  });

  it('completes whatever is still pending when the signal is aborted', async () => {
    const controller = new AbortController();
    const { source, state } = makeSource(
      [
        // Completes 0 and announces 2, so 1 and 2 are pending afterwards.
        { hasNext: true, pending: [{ id: '2' }], completed: [{ id: '0' }] },
      ],
      { failAt: 1, failure: new Error('aborted') },
    );
    const wrapped = completePendingOnAbort(
      source,
      [{ id: '0' }, { id: '1' }],
      controller.signal,
      finalPayload,
    );
    expect((await wrapped.next()).done).toBe(false);
    controller.abort(new Error('aborted'));
    expect(await wrapped.next()).toEqual({
      done: false,
      value: {
        hasNext: false,
        completed: [
          { id: '1', aborted: true },
          { id: '2', aborted: true },
        ],
      },
    });
    expect(state.returned).toBe(true);
    expect(await wrapped.next()).toEqual({ done: true, value: undefined });
  });

  it('passes a rejection through when the signal is not aborted', async () => {
    const { source, state } = makeSource([], {
      failAt: 0,
      failure: new Error('boom'),
    });
    const wrapped = completePendingOnAbort(
      source,
      [{ id: '0' }],
      new AbortController().signal,
      finalPayload,
    );
    await expect(wrapped.next()).rejects.toThrow('boom');
    expect(state.returned).toBe(false);
  });

  it('forwards return() to the source before the first next()', async () => {
    const { source, state } = makeSource([{ hasNext: false }]);
    const wrapped = completePendingOnAbort(
      source,
      [],
      new AbortController().signal,
      finalPayload,
    );
    await wrapped.return();
    expect(state.returned).toBe(true);
  });

  it('forwards throw() and [Symbol.asyncDispose]() to the source', async () => {
    const first = makeSource([{ hasNext: false }]);
    const wrappedFirst = completePendingOnAbort(
      first.source,
      [],
      new AbortController().signal,
      finalPayload,
    );
    await expect(wrappedFirst.throw(new Error('boom'))).rejects.toThrow('boom');
    expect(first.state.returned).toBe(true);

    const second = makeSource([{ hasNext: false }]);
    const wrappedSecond = completePendingOnAbort(
      second.source,
      [],
      new AbortController().signal,
      finalPayload,
    );
    await wrappedSecond[Symbol.asyncDispose]();
    expect(second.state.returned).toBe(true);
  });
});

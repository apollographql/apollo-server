import { describe, expect, it } from 'vitest';
import { mapAsyncIterable } from '../../utils/mapAsyncIterable.js';

// A source whose cleanup we can observe. `started` and `cleanedUp` tell us
// whether the generator body ran at all and whether its `finally` ran.
function makeSource() {
  const state = { started: false, cleanedUp: false };
  const source = (async function* () {
    try {
      state.started = true;
      yield 1;
      yield 2;
      yield 3;
    } finally {
      state.cleanedUp = true;
    }
  })();
  return { source, state };
}

describe('mapAsyncIterable', () => {
  it('maps each value', async () => {
    const { source, state } = makeSource();
    const mapped = mapAsyncIterable(source, async (n) => n * 10);
    const values = [];
    for await (const value of mapped) {
      values.push(value);
    }
    expect(values).toEqual([10, 20, 30]);
    expect(state.cleanedUp).toBe(true);
  });

  // This is the reason mapAsyncIterable is not written as an async generator:
  // calling return() on an async generator that hasn't started does not touch
  // its source, so the source's cleanup never runs. The first test shows that
  // such a generator lacks the property; the second shows mapAsyncIterable
  // has it.
  it('an async generator would not forward return() before the first next()', async () => {
    const { source, state } = makeSource();
    expect(await source.next()).toEqual({ done: false, value: 1 });
    expect(state.cleanedUp).toBe(false);

    async function* generatorMap<T, U>(
      iterable: AsyncIterable<T>,
      fn: (value: T) => Promise<U>,
    ): AsyncIterable<U> {
      for await (const value of iterable) {
        yield await fn(value);
      }
    }
    const mapped = generatorMap(source, async (n) => n * 10);
    await mapped[Symbol.asyncIterator]().return?.();
    expect(state.cleanedUp).toBe(false);
    // The source is still live; nothing closed it.
    expect(await source.next()).toEqual({ done: false, value: 2 });
    await source.return(undefined);
    expect(state.cleanedUp).toBe(true);
  });

  it('forwards return() to the source before the first next()', async () => {
    const { source, state } = makeSource();
    // Pull one value from the source directly so that it is suspended inside
    // the `try`, the way a @stream source is after execution.
    expect(await source.next()).toEqual({ done: false, value: 1 });
    expect(state.started).toBe(true);
    expect(state.cleanedUp).toBe(false);

    const mapped = mapAsyncIterable(source, async (n) => n * 10);
    await mapped.return();
    expect(state.cleanedUp).toBe(true);
    expect(await source.next()).toEqual({ done: true, value: undefined });
  });

  it('forwards throw() to the source as a return()', async () => {
    const { source, state } = makeSource();
    expect(await source.next()).toEqual({ done: false, value: 1 });
    const mapped = mapAsyncIterable(source, async (n) => n * 10);
    await expect(mapped.throw(new Error('boom'))).rejects.toThrow('boom');
    expect(state.cleanedUp).toBe(true);
  });

  it('forwards [Symbol.asyncDispose]() to the source', async () => {
    const { source, state } = makeSource();
    expect(await source.next()).toEqual({ done: false, value: 1 });
    const mapped = mapAsyncIterable(source, async (n) => n * 10);
    await mapped[Symbol.asyncDispose]();
    expect(state.cleanedUp).toBe(true);
  });

  it('closes the source when the mapping function rejects', async () => {
    const { source, state } = makeSource();
    const mapped = mapAsyncIterable(source, async (n) => {
      if (n === 2) {
        throw new Error('boom');
      }
      return n * 10;
    });
    const values: number[] = [];
    await expect(
      (async () => {
        for await (const value of mapped) {
          values.push(value);
        }
      })(),
    ).rejects.toThrow('boom');
    expect(values).toEqual([10]);
    expect(state.cleanedUp).toBe(true);
    expect(await source.next()).toEqual({ done: true, value: undefined });
  });

  it('reports the mapping error even if closing the source fails', async () => {
    let returned = false;
    const source: AsyncGenerator<number, void, void> = {
      [Symbol.asyncIterator]: () => source,
      [Symbol.asyncDispose]: async () => {},
      async next() {
        return { done: false, value: 1 };
      },
      async return() {
        returned = true;
        throw new Error('cleanup failed');
      },
      async throw(error: unknown) {
        throw error;
      },
    };
    const mapped = mapAsyncIterable(source, async () => {
      throw new Error('boom');
    });
    await expect(mapped.next()).rejects.toThrow('boom');
    expect(returned).toBe(true);
  });

  it('forwards return() to the source when a consumer stops early', async () => {
    const { source, state } = makeSource();
    const mapped = mapAsyncIterable(source, async (n) => n * 10);
    for await (const value of mapped) {
      expect(value).toBe(10);
      break;
    }
    expect(state.cleanedUp).toBe(true);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { whenResultIsFinished } from '../../utils/schemaInstrumentation.js';

describe('whenResultIsFinished', () => {
  it('passes result of Promise to the callback', async () => {
    const expected = 1;
    const result = Promise.resolve(expected);
    const callback = vi.fn();
    whenResultIsFinished(result, callback);
    await new Promise((r) => setImmediate(r));
    expect(callback).toHaveBeenCalledWith(null, expected);
  });
  it('passes result of Array of Promises to the callback', async () => {
    const expected = 1;
    const result = [Promise.resolve(expected)];
    const callback = vi.fn();
    whenResultIsFinished(result, callback);
    await new Promise((r) => setImmediate(r));
    expect(callback).toHaveBeenCalledWith(null, [expected]);
  });
  it('passes result which is not asynchronous directly to the callback', async () => {
    const expected = 1;
    const result = expected;
    const callback = vi.fn();
    whenResultIsFinished(result, callback);
    await new Promise((r) => setImmediate(r));
    expect(callback).toHaveBeenCalledWith(null, expected);
  });
  it('passes result of Promise of Array of Promises to the callback', async () => {
    const expected = 1;
    const result = Promise.resolve([Promise.resolve(expected)]);
    const callback = vi.fn();
    whenResultIsFinished(result, callback);
    await new Promise((r) => setImmediate(r));
    expect(callback).toHaveBeenCalledWith(null, [expected]);
  });
});

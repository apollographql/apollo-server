// The test suite does not depend on any particular test runner. Instead, the
// integration passes in the pieces of its runner that the suite uses. Jest and
// Vitest both fit this interface directly (see the README for how to call
// `defineIntegrationTestSuite` with each).

export type TestFunction = () => void | Promise<unknown>;

export interface DescribeFunction {
  (name: string, fn: () => void): void;
  skip(name: string, fn: () => void): void;
}

export interface ItFunction {
  (name: string, fn: TestFunction, timeout?: number): void;
  skip(name: string, fn: TestFunction, timeout?: number): void;
}

export type HookFunction = (fn: TestFunction) => void;

// A mock function as produced by `jest.fn()` or `vi.fn()`: callable, and
// recording its calls.
export type MockFn<T extends (...args: any[]) => any> = T & {
  mock: { calls: Parameters<T>[] };
  mockReturnValue(value: ReturnType<T>): MockFn<T>;
  mockImplementationOnce(impl: T): MockFn<T>;
};

export type SpiedFn<T extends (...args: any[]) => any> = MockFn<T> & {
  mockRestore(): void;
};

// `expect` is deliberately loosely typed: the suite uses the common matchers
// (toEqual, toBe, toMatchInlineSnapshot, toHaveBeenCalledTimes, ...) that Jest
// and Vitest share, and typing them precisely would tie the suite to one of
// those runners' type definitions.
export interface ExpectFunction {
  (actual: unknown): any;
  objectContaining(expected: Record<string, unknown>): any;
  arrayContaining(expected: unknown[]): any;
  stringContaining(expected: string): any;
  any(constructor: unknown): any;
}

export interface IntegrationTestFramework {
  describe: DescribeFunction;
  it: ItFunction;
  beforeAll: HookFunction;
  afterAll: HookFunction;
  beforeEach: HookFunction;
  afterEach: HookFunction;
  expect: ExpectFunction;
  fn: <T extends (...args: any[]) => any>(implementation?: T) => MockFn<T>;
  spyOn: <O extends object, K extends keyof O>(
    object: O,
    method: K,
  ) => O[K] extends (...args: any[]) => any ? SpiedFn<O[K]> : never;
}

// A small replacement for `it.each` and `describe.each`: `each(it, cases)(name,
// fn)` defines one test per case, spreading array cases into the function's
// arguments and substituting each `%s` in the name with the corresponding
// argument.
export function each<Case>(
  definer: (name: string, fn: any, timeout?: number) => void,
  cases: readonly Case[],
) {
  return (
    name: string,
    fn: (...args: Case extends readonly unknown[] ? Case : [Case]) => unknown,
    timeout?: number,
  ) => {
    for (const c of cases) {
      const args = (Array.isArray(c) ? c : [c]) as unknown[];
      let i = 0;
      const testName = name.replace(/%s/g, () => String(args[i++]));
      definer(
        testName,
        () => (fn as (...args: unknown[]) => unknown)(...args),
        timeout,
      );
    }
  };
}

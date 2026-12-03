// The suite files are written against `IntegrationTestRunner`: the shape of
// Jest's `describe`, `it` and the four hooks, with `.skip` and `.each` on
// `describe` and `it`. Jest's and Vitest's globals have exactly this shape;
// `NodeTestRunner` gives node:test the same one. Assertions use the standalone
// `expect` package and mocks use `jest-mock`; both are plain libraries with no
// runner inside.

import * as nodeTest from 'node:test';

export type TestFunction = (() => void) | (() => Promise<void>);

type DescribeFn = (name: string, body: () => void) => void;
type ItFn = (name: string, fn: TestFunction, timeout?: number) => void;
type HookFn = (fn: TestFunction) => void;

type EachFn = <Case>(
  cases: readonly Case[],
) => (
  name: string,
  fn: (
    ...args: Case extends readonly unknown[] ? Case : [Case]
  ) => void | Promise<void>,
  timeout?: number,
) => void;

/** The parts of a test runner that the suite uses. */
export interface IntegrationTestRunner {
  describe: DescribeFn & { skip: DescribeFn; each: EachFn };
  it: ItFn & { skip: ItFn; each: EachFn };
  beforeAll: HookFn;
  afterAll: HookFn;
  beforeEach: HookFn;
  afterEach: HookFn;
}

/**
 * Node's built-in test runner (`node --test`) as an `IntegrationTestRunner`.
 * node:test's `it` takes an options object rather than a timeout number, and
 * `describe` and `it` have no `each`, so this adapts both.
 */
export class NodeTestRunner implements IntegrationTestRunner {
  // node:test has no default test timeout (a stuck test hangs the run), while
  // the suite is written against Jest's and Vitest's 5-second default. Match that
  // unless a test sets its own.
  private readonly defaultTimeoutMs: number;

  constructor({ defaultTimeoutMs = 5000 }: { defaultTimeoutMs?: number } = {}) {
    this.defaultTimeoutMs = defaultTimeoutMs;
  }

  // `describe` and `it` can't be plain methods: the runner interface puts
  // `.skip` and `.each` on the functions themselves, which class method
  // syntax can't express, so they are assembled here from the methods below.
  readonly describe = Object.assign(
    (name: string, body: () => void) => this.describeImpl(false, name, body),
    {
      skip: (name: string, body: () => void) =>
        this.describeImpl(true, name, body),
      each: this.each((name: string, body: () => void) =>
        this.describeImpl(false, name, body),
      ),
    },
  );
  readonly it = Object.assign(
    (name: string, fn: TestFunction, timeout?: number) =>
      this.itImpl(false, name, fn, timeout),
    {
      skip: (name: string, fn: TestFunction, timeout?: number) =>
        this.itImpl(true, name, fn, timeout),
      each: this.each((name: string, fn: TestFunction, timeout?: number) =>
        this.itImpl(false, name, fn, timeout),
      ),
    },
  );

  beforeAll(fn: TestFunction): void {
    nodeTest.before(fn as () => Promise<void>);
  }
  afterAll(fn: TestFunction): void {
    nodeTest.after(fn as () => Promise<void>);
  }
  beforeEach(fn: TestFunction): void {
    nodeTest.beforeEach(fn as () => Promise<void>);
  }
  afterEach(fn: TestFunction): void {
    nodeTest.afterEach(fn as () => Promise<void>);
  }

  private describeImpl(skip: boolean, name: string, body: () => void): void {
    if (skip) {
      nodeTest.describe(name, { skip: true }, body);
    } else {
      nodeTest.describe(name, body);
    }
  }

  // node:test's `it` takes an options object rather than a timeout number.
  private itImpl(
    skip: boolean,
    name: string,
    fn: TestFunction,
    timeout?: number,
  ): void {
    nodeTest.it(
      name,
      { skip, timeout: timeout ?? this.defaultTimeoutMs },
      fn as () => Promise<void>,
    );
  }

  // `each(cases)('name with %s', fn)`: one test per case, array cases spread
  // into the arguments, each `%s` in the name replaced by the next argument.
  private each(
    definer: (name: string, fn: any, timeout?: number) => void,
  ): EachFn {
    return (cases) => (name, fn, timeout) => {
      for (const c of cases) {
        const args = (Array.isArray(c) ? c : [c]) as unknown[];
        let i = 0;
        const testName = name.replace(/%s/g, () => String(args[i++]));
        definer(
          testName,
          () => (fn as (...a: unknown[]) => unknown)(...args),
          timeout,
        );
      }
    };
  }
}

import { GraphQLError, type GraphQLFormattedError } from 'graphql';
import { unwrapResolverError } from '@apollo/server/errors';

import { normalizeAndFormatErrors } from '../errorNormalize.js';
import { vi, describe, it, expect } from 'vitest';

describe('Errors', () => {
  describe('normalizeAndFormatErrors', () => {
    const message = 'message';
    const code = 'CODE';
    const key = 'value';

    it('exposes a stacktrace in debug mode', () => {
      const thrown = new Error(message);
      (thrown as any).key = key;
      const [error] = normalizeAndFormatErrors(
        [
          new GraphQLError(thrown.message, {
            originalError: thrown,
            extensions: { code, key },
          }),
        ],
        { includeStacktraceInErrorResponses: true },
      ).formattedErrors;
      expect(error.message).toEqual(message);
      expect(error.extensions?.key).toEqual(key);
      expect(error.extensions).not.toHaveProperty('exception'); // Removed in AS4
      expect(error.extensions?.code).toEqual(code);
      // stacktrace should exist
      expect(error.extensions?.stacktrace).toBeDefined();
    });
    it('includes the cause chain in the stacktrace', () => {
      function throwingResolver() {
        return new Error('thrown in a resolver', {
          cause: new Error('socket closed'),
        });
      }
      const thrown = throwingResolver();
      const wrapped = new GraphQLError('Context creation failed', {
        cause: thrown,
      });
      const [error] = normalizeAndFormatErrors([wrapped], {
        includeStacktraceInErrorResponses: true,
      }).formattedErrors;
      const stacktrace = error.extensions?.stacktrace as string[];
      const thrownLines = thrown.stack!.split('\n');
      const socketLines = (thrown.cause as Error).stack!.split('\n');
      expect(stacktrace).toEqual([
        ...wrapped.stack!.split('\n'),
        `Caused by: ${thrownLines[0]}`,
        ...thrownLines.slice(1),
        `Caused by: ${socketLines[0]}`,
        ...socketLines.slice(1),
      ]);
      expect(stacktrace[0]).toBe('GraphQLError: Context creation failed');
      expect(stacktrace).toContain('Caused by: Error: thrown in a resolver');
      expect(stacktrace).toContain('Caused by: Error: socket closed');
      expect(
        stacktrace.find((line) => line.includes('throwingResolver')),
      ).toBeDefined();
    });

    it('does not repeat a cause whose stack the wrapper already carries', () => {
      const thrown = new Error('thrown in a resolver');
      // graphql-js wraps resolver errors with `originalError`, which copies
      // the stack onto the wrapper and sets it as the cause.
      const located = new GraphQLError(thrown.message, {
        path: ['a'],
        originalError: thrown,
      });
      expect(located.stack).toBe(thrown.stack);
      const [error] = normalizeAndFormatErrors([located], {
        includeStacktraceInErrorResponses: true,
      }).formattedErrors;
      expect(error.extensions?.stacktrace).toEqual(thrown.stack!.split('\n'));
    });

    it('stops at a cycle in the cause chain', () => {
      const a = new Error('a');
      const b = new Error('b', { cause: a });
      (a as { cause?: unknown }).cause = b;
      const [error] = normalizeAndFormatErrors(
        [new GraphQLError('w', { cause: a })],
        {
          includeStacktraceInErrorResponses: true,
        },
      ).formattedErrors;
      const stacktrace = error.extensions?.stacktrace as string[];
      expect(stacktrace.filter((l) => l.startsWith('Caused by:'))).toEqual([
        'Caused by: Error: a',
        'Caused by: Error: b',
      ]);
    });

    it('hides stacktrace by default', () => {
      const thrown = new Error(message);
      (thrown as any).key = key;
      const error = normalizeAndFormatErrors([
        new GraphQLError(thrown.message, { originalError: thrown }),
      ]).formattedErrors[0];
      expect(error.message).toEqual(message);
      expect(error.extensions?.code).toEqual('INTERNAL_SERVER_ERROR');
      expect(error.extensions).not.toHaveProperty('exception'); // Removed in AS4
      // stacktrace should not exist
      expect(error.extensions).not.toHaveProperty('stacktrace');
    });
    it('strips an existing stacktrace extension when not in debug mode', () => {
      const error = normalizeAndFormatErrors([
        new GraphQLError(message, {
          extensions: { code, key, stacktrace: ['from a subgraph'] },
        }),
      ]).formattedErrors[0];
      expect(error.extensions?.key).toEqual(key);
      expect(error.extensions).not.toHaveProperty('stacktrace');
    });
    it('exposes extensions on error as extensions field and provides code', () => {
      const error = normalizeAndFormatErrors([
        new GraphQLError(message, {
          extensions: { code, key },
        }),
      ]).formattedErrors[0];
      expect(error.message).toEqual(message);
      expect(error.extensions?.key).toEqual(key);
      expect(error.extensions).not.toHaveProperty('exception'); // Removed in AS4
      expect(error.extensions?.code).toEqual(code);
    });
    it('calls formatError after exposing the code and stacktrace', () => {
      const error = new GraphQLError(message, {
        extensions: { code, key },
      });
      const formatError = vi.fn(
        (fErr: GraphQLFormattedError, _err: unknown) => fErr,
      );
      normalizeAndFormatErrors([error], {
        formatError,
        includeStacktraceInErrorResponses: true,
      });

      expect(formatError).toHaveBeenCalledTimes(1);

      const formatErrorArgs = formatError.mock.calls[0];
      expect(formatErrorArgs[0].message).toEqual(message);
      expect(formatErrorArgs[0].extensions?.key).toEqual(key);
      expect(formatErrorArgs[0].extensions?.code).toEqual(code);
      expect(formatErrorArgs[1]).toEqual(error);
    });
    it('Formats native Errors in a JSON-compatible way', () => {
      const error = new Error('Hello');
      const [formattedError] = normalizeAndFormatErrors([
        error,
      ]).formattedErrors;
      expect(JSON.parse(JSON.stringify(formattedError)).message).toBe('Hello');
    });

    describe('formatError can be used to provide AS3-compatible extensions', () => {
      function formatError(
        formattedError: GraphQLFormattedError,
        error: unknown,
      ) {
        const originalError = unwrapResolverError(error);
        const exception: Record<string, unknown> = {
          ...(typeof originalError === 'object' ? originalError : null),
        };
        delete exception.extensions;
        if (formattedError.extensions?.stacktrace) {
          exception.stacktrace = formattedError.extensions.stacktrace;
        }
        const extensions: Record<string, unknown> = {
          ...formattedError.extensions,
          exception,
        };
        delete extensions.stacktrace;

        return {
          ...formattedError,
          extensions,
        };
      }

      it('with stack trace', () => {
        const thrown = new Error(message);
        (thrown as any).key = key;
        const errors = normalizeAndFormatErrors([thrown], {
          formatError,
          includeStacktraceInErrorResponses: true,
        }).formattedErrors;
        expect(errors).toHaveLength(1);
        const [error] = errors;
        expect(error.extensions?.exception).toHaveProperty('stacktrace');
        delete (error as any).extensions.exception.stacktrace;
        expect(error).toMatchInlineSnapshot(`
          {
            "extensions": {
              "code": "INTERNAL_SERVER_ERROR",
              "exception": {
                "key": "value",
              },
            },
            "message": "message",
          }
        `);
      });

      it('without stack trace', () => {
        const thrown = new Error(message);
        (thrown as any).key = key;
        const errors = normalizeAndFormatErrors([thrown], {
          formatError,
          includeStacktraceInErrorResponses: false,
        }).formattedErrors;
        expect(errors).toHaveLength(1);
        const [error] = errors;
        expect(error).toMatchInlineSnapshot(`
          {
            "extensions": {
              "code": "INTERNAL_SERVER_ERROR",
              "exception": {
                "key": "value",
              },
            },
            "message": "message",
          }
        `);
      });
    });
  });
});

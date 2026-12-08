// The functions in this file are not part of Apollo Server's external API.

import {
  GraphQLError,
  type GraphQLErrorExtensions,
  type GraphQLFormattedError,
} from 'graphql';
import { ApolloServerErrorCode } from './errors/index.js';
import type { HTTPGraphQLHead } from './externalTypes/http.js';
import { mergeHTTPGraphQLHead, newHTTPGraphQLHead } from './runHttpQuery.js';
import { HeaderMap } from './utils/HeaderMap.js';

// This function accepts any value that were thrown and convert it to GraphQLFormattedError.
// It also add default extensions.code and copy stack trace onto an extension if requested.
// Additionally, it returns an `HTTPGraphQLHead` created from combining the values of any
// `HTTPGraphqlHead` objects found on `extensions.http` (the behavior when multiple errors
// set a status code or set the same header should be treated as undefined); these extensions
// are removed from the formatted error.
//
// This function should not throw.
export function normalizeAndFormatErrors(
  errors: ReadonlyArray<unknown>,
  options: {
    formatError?: (
      formattedError: GraphQLFormattedError,
      error: unknown,
    ) => GraphQLFormattedError;
    includeStacktraceInErrorResponses?: boolean;
  } = {},
): {
  formattedErrors: Array<GraphQLFormattedError>;
  httpFromErrors: HTTPGraphQLHead;
} {
  const formatError = options.formatError ?? ((error) => error);
  const httpFromErrors = newHTTPGraphQLHead();

  return {
    httpFromErrors,
    formattedErrors: errors.map((error) => {
      try {
        return formatError(enrichError(error), error);
      } catch (formattingError) {
        if (options.includeStacktraceInErrorResponses) {
          // includeStacktraceInErrorResponses is used in development
          // so it will be helpful to show errors thrown by formatError hooks in that mode
          return enrichError(formattingError);
        } else {
          // obscure error
          return {
            message: 'Internal server error',
            extensions: { code: ApolloServerErrorCode.INTERNAL_SERVER_ERROR },
          };
        }
      }
    }),
  };

  function enrichError(maybeError: unknown): GraphQLFormattedError {
    const graphqlError = ensureGraphQLError(maybeError);

    const extensions: GraphQLErrorExtensions = {
      ...graphqlError.extensions,
      code:
        graphqlError.extensions.code ??
        ApolloServerErrorCode.INTERNAL_SERVER_ERROR,
    };

    if (isPartialHTTPGraphQLHead(extensions.http)) {
      mergeHTTPGraphQLHead(httpFromErrors, {
        headers: new HeaderMap(),
        ...extensions.http,
      });
      delete extensions.http;
    }

    if (options.includeStacktraceInErrorResponses) {
      extensions.stacktrace = stacktraceWithCauses(graphqlError);
    } else {
      // Errors forwarded from elsewhere (eg, subgraph responses via a gateway)
      // may already carry a stacktrace extension; don't leak it.
      delete extensions.stacktrace;
    }

    return { ...graphqlError.toJSON(), extensions };
  }
}

// The lines of the `stacktrace` extension: the error's own stack trace,
// followed by the trace of each error in its `cause` chain, introduced by a
// "Caused by:" line. graphql-js copies a resolver error's stack onto the
// GraphQLError it wraps around it (and makes the resolver error its cause), so
// a cause whose stack is identical to its parent's is not repeated.
function stacktraceWithCauses(error: Error): string[] | undefined {
  if (error.stack == null) {
    return undefined;
  }
  const lines = error.stack.split('\n');
  const seen = new Set<Error>([error]);
  let previous: Error = error;
  let cause: unknown = error.cause;
  while (cause instanceof Error && !seen.has(cause)) {
    seen.add(cause);
    if (cause.stack != null && cause.stack !== previous.stack) {
      const [first, ...rest] = cause.stack.split('\n');
      lines.push(`Caused by: ${first}`, ...rest);
    }
    previous = cause;
    cause = cause.cause;
  }
  return lines;
}

export function ensureError(maybeError: unknown): Error {
  return maybeError instanceof Error
    ? maybeError
    : new GraphQLError('Unexpected error value: ' + String(maybeError));
}

export function ensureGraphQLError(
  maybeError: unknown,
  messagePrefixIfNotGraphQLError: string = '',
): GraphQLError {
  const error: Error = ensureError(maybeError);

  return error instanceof GraphQLError
    ? error
    : new GraphQLError(messagePrefixIfNotGraphQLError + error.message, {
        cause: error,
      });
}

function isPartialHTTPGraphQLHead(x: unknown): x is Partial<HTTPGraphQLHead> {
  return (
    !!x &&
    typeof x === 'object' &&
    (!('status' in x) || typeof (x as any).status === 'number') &&
    (!('headers' in x) || (x as any).headers instanceof Map)
  );
}

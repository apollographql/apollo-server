import type { Logger } from '@apollo/utils.logger';
import { mapAsyncIterable } from './utils/mapAsyncIterable.js';
import type {
  BaseContext,
  GraphQLRequest,
  HTTPGraphQLHead,
  HTTPGraphQLRequest,
  HTTPGraphQLResponse,
} from './externalTypes/index.js';
import {
  type ApolloServer,
  type ApolloServerInternals,
  chooseContentTypeForSingleResultResponse,
  internalExecuteOperation,
  MEDIA_TYPES,
  type SchemaDerivedData,
} from './ApolloServer.js';
import {
  type FormattedExecutionResult,
  type FormattedInitialIncrementalExecutionResult,
  type FormattedSubsequentIncrementalExecutionResult,
  Kind,
} from 'graphql';
import { BadRequestError } from './internalErrorClasses.js';
import Negotiator from 'negotiator';
import { HeaderMap } from './utils/HeaderMap.js';
import { MIMEType } from 'whatwg-mimetype';

function fieldIfString(
  o: Record<string, unknown>,
  fieldName: string,
): string | undefined {
  const value = o[fieldName];
  if (typeof value === 'string') {
    return value;
  }
  return undefined;
}

function searchParamIfSpecifiedOnce(
  searchParams: URLSearchParams,
  paramName: string,
) {
  const values = searchParams.getAll(paramName);
  switch (values.length) {
    case 0:
      return undefined;
    case 1:
      return values[0];
    default:
      throw new BadRequestError(
        `The '${paramName}' search parameter may only be specified once.`,
      );
  }
}

function jsonParsedSearchParamIfSpecifiedOnce(
  searchParams: URLSearchParams,
  fieldName: string,
): Record<string, unknown> | undefined {
  const value = searchParamIfSpecifiedOnce(searchParams, fieldName);
  if (value === undefined) {
    return undefined;
  }
  let hopefullyRecord;
  try {
    hopefullyRecord = JSON.parse(value);
  } catch {
    throw new BadRequestError(
      `The ${fieldName} search parameter contains invalid JSON.`,
    );
  }
  if (!isStringRecord(hopefullyRecord)) {
    throw new BadRequestError(
      `The ${fieldName} search parameter should contain a JSON-encoded object.`,
    );
  }
  return hopefullyRecord;
}

function fieldIfRecord(
  o: Record<string, unknown>,
  fieldName: string,
): Record<string, unknown> | undefined {
  const value = o[fieldName];
  if (isStringRecord(value)) {
    return value;
  }
  return undefined;
}

function isStringRecord(o: unknown): o is Record<string, unknown> {
  return (
    !!o && typeof o === 'object' && !Buffer.isBuffer(o) && !Array.isArray(o)
  );
}

function isNonEmptyStringRecord(o: unknown): o is Record<string, unknown> {
  return isStringRecord(o) && Object.keys(o).length > 0;
}

function ensureQueryIsStringOrMissing(query: unknown) {
  if (!query || typeof query === 'string') {
    return;
  }
  // Check for a common error first.
  if ((query as any).kind === Kind.DOCUMENT) {
    throw new BadRequestError(
      "GraphQL queries must be strings. It looks like you're sending the " +
        'internal graphql-js representation of a parsed query in your ' +
        'request instead of a request in the GraphQL query language. You ' +
        'can convert an AST to a string using the `print` function from ' +
        '`graphql`, or use a client like `apollo-client` which converts ' +
        'the internal representation to a string for you.',
    );
  } else {
    throw new BadRequestError('GraphQL queries must be strings.');
  }
}

export async function runHttpQuery<TContext extends BaseContext>({
  server,
  httpRequest,
  contextValue,
  schemaDerivedData,
  internals,
  sharedResponseHTTPGraphQLHead,
}: {
  server: ApolloServer<TContext>;
  httpRequest: HTTPGraphQLRequest;
  contextValue: TContext;
  schemaDerivedData: SchemaDerivedData;
  internals: ApolloServerInternals<TContext>;
  sharedResponseHTTPGraphQLHead: HTTPGraphQLHead | null;
}): Promise<HTTPGraphQLResponse> {
  let graphQLRequest: GraphQLRequest;

  switch (httpRequest.method) {
    case 'POST': {
      if (!isNonEmptyStringRecord(httpRequest.body)) {
        throw new BadRequestError(
          'POST body missing, invalid Content-Type, or JSON object has no keys.',
        );
      }

      ensureQueryIsStringOrMissing(httpRequest.body.query);

      if (typeof httpRequest.body.variables === 'string') {
        throw new BadRequestError(
          '`variables` in a POST body should be provided as an object, not a recursively JSON-encoded string.',
        );
      }

      if (typeof httpRequest.body.extensions === 'string') {
        throw new BadRequestError(
          '`extensions` in a POST body should be provided as an object, not a recursively JSON-encoded string.',
        );
      }

      if (
        'extensions' in httpRequest.body &&
        httpRequest.body.extensions !== null &&
        !isStringRecord(httpRequest.body.extensions)
      ) {
        throw new BadRequestError(
          '`extensions` in a POST body must be an object if provided.',
        );
      }

      if (
        'variables' in httpRequest.body &&
        httpRequest.body.variables !== null &&
        !isStringRecord(httpRequest.body.variables)
      ) {
        throw new BadRequestError(
          '`variables` in a POST body must be an object if provided.',
        );
      }

      if (
        'operationName' in httpRequest.body &&
        httpRequest.body.operationName !== null &&
        typeof httpRequest.body.operationName !== 'string'
      ) {
        throw new BadRequestError(
          '`operationName` in a POST body must be a string if provided.',
        );
      }

      graphQLRequest = {
        query: fieldIfString(httpRequest.body, 'query'),
        operationName: fieldIfString(httpRequest.body, 'operationName'),
        variables: fieldIfRecord(httpRequest.body, 'variables'),
        extensions: fieldIfRecord(httpRequest.body, 'extensions'),
        http: httpRequest,
      };

      break;
    }

    case 'GET': {
      const contentType = httpRequest.headers.get('content-type');
      if (contentType !== undefined) {
        const contentTypeParsed = MIMEType.parse(contentType);
        if (
          contentTypeParsed === null ||
          contentTypeParsed.essence !== 'application/json'
        ) {
          throw new BadRequestError(
            'GET requests may not have a content-type header other than application/json.',
            { extensions: { http: newHTTPGraphQLHead(415) } },
          );
        }
      }

      const searchParams = new URLSearchParams(httpRequest.search);

      graphQLRequest = {
        query: searchParamIfSpecifiedOnce(searchParams, 'query'),
        operationName: searchParamIfSpecifiedOnce(
          searchParams,
          'operationName',
        ),
        variables: jsonParsedSearchParamIfSpecifiedOnce(
          searchParams,
          'variables',
        ),
        extensions: jsonParsedSearchParamIfSpecifiedOnce(
          searchParams,
          'extensions',
        ),
        http: httpRequest,
      };

      break;
    }
    default:
      throw new BadRequestError(
        'Apollo Server supports only GET/POST requests.',
        {
          extensions: {
            http: {
              status: 405,
              headers: new HeaderMap([['allow', 'GET, POST']]),
            },
          },
        },
      );
  }

  const graphQLResponse = await internalExecuteOperation(
    {
      server,
      graphQLRequest,
      internals,
      schemaDerivedData,
      sharedResponseHTTPGraphQLHead,
    },
    { contextValue },
  );

  if (graphQLResponse.body.kind === 'single') {
    if (!graphQLResponse.http.headers.get('content-type')) {
      // If we haven't already set the content-type (via a plugin or something),
      // decide which content-type to use based on the accept header.
      const contentType = chooseContentTypeForSingleResultResponse(httpRequest);
      if (contentType === null) {
        throw new BadRequestError(
          `An 'accept' header was provided for this request which does not accept ` +
            `${MEDIA_TYPES.APPLICATION_JSON} or ${MEDIA_TYPES.APPLICATION_GRAPHQL_RESPONSE_JSON}`,
          // Use 406 Not Accepted
          { extensions: { http: { status: 406 } } },
        );
      }
      graphQLResponse.http.headers.set('content-type', contentType);
    }

    return {
      ...graphQLResponse.http,
      body: {
        kind: 'complete',
        string: await internals.stringifyResult(
          orderExecutionResultFields(graphQLResponse.body.singleResult),
        ),
      },
    };
  }

  if (sharedResponseHTTPGraphQLHead !== null) {
    // The response to a batched HTTP request is a single JSON array, which
    // can't carry a multipart incremental delivery response for one of its
    // operations. We only find this out after execution, since the operation
    // is valid and ran like any other.
    await closeAbandonedIncrementalResults(
      server.logger,
      graphQLResponse.body.subsequentResults,
    );
    throw new BadRequestError(
      'Incremental delivery is not implemented for batch requests',
    );
  }

  // Note that incremental delivery is not yet part of the official GraphQL
  // spec. We are implementing a proposed version of the spec, and require
  // clients to explicitly state `incrementalSpec=v0.2`. Once incremental
  // delivery has been added to the GraphQL spec, we may support `accept`
  // headers without `incrementalSpec` as well (perhaps with slightly different
  // behavior if anything has changed).
  const acceptHeader = httpRequest.headers.get('accept');
  const negotiator = new Negotiator({ headers: { accept: acceptHeader } });
  // The incremental response is the only one we can send for this operation, so
  // we send it to any client that states that it accepts it, even one that
  // would rather have something else. Check each media range on its own: over
  // the whole header, one without `incrementalSpec` (such as `*/*`) can outrank
  // it.
  const acceptsIncrementalSpec = acceptHeader?.split(',').some(
    (mediaRange) =>
      // mediaType() will return the first one that matches, so if the range
      // doesn't include the incrementalSpec parameter it will match the first
      // one here, which isn't good enough.
      new Negotiator({ headers: { accept: mediaRange } }).mediaType([
        MEDIA_TYPES.MULTIPART_MIXED_NO_INCREMENTAL_SPEC,
        MEDIA_TYPES.MULTIPART_MIXED_INCREMENTAL,
      ]) === MEDIA_TYPES.MULTIPART_MIXED_INCREMENTAL,
  );

  if (!acceptsIncrementalSpec) {
    // The client ran an operation that would yield multiple parts, but didn't
    // specify `accept: multipart/mixed; incrementalSpec=v0.2`. We return an
    // error, worded by what the client did ask for.
    const prefix =
      'Apollo Server received an operation that uses incremental delivery ' +
      '(@defer or @stream), but ';
    const suffix =
      ' To enable incremental delivery support, add the HTTP header ' +
      `'Accept: ${MEDIA_TYPES.MULTIPART_MIXED_INCREMENTAL}'.`;
    let message: string;
    if (
      // We don't include the legacy format in the negotiation above, because a
      // client that accepts both formats (even if it prefers the legacy one)
      // should get the v0.2 response that it accepts. We only check for it
      // here, to word the error for a client that accepts the legacy format
      // but not v0.2 (and not `multipart/mixed` without a parameter, which
      // gets the next message instead).
      negotiator.mediaType([
        MEDIA_TYPES.MULTIPART_MIXED_NO_INCREMENTAL_SPEC,
      ]) === undefined &&
      negotiator.mediaType([MEDIA_TYPES.MULTIPART_MIXED_LEGACY_DEFER_SPEC]) ===
        MEDIA_TYPES.MULTIPART_MIXED_LEGACY_DEFER_SPEC
    ) {
      message =
        prefix +
        'the client asked for the legacy incremental delivery format ' +
        `('${MEDIA_TYPES.MULTIPART_MIXED_LEGACY_DEFER_SPEC}'), which is no ` +
        'longer supported by Apollo Server.' +
        suffix;
    } else if (
      acceptHeader &&
      // Media types are case-insensitive, and Negotiator returns them in the
      // client's spelling.
      negotiator
        .mediaTypes()
        .some((mediaType) => mediaType.toLowerCase() === 'multipart/mixed')
    ) {
      message =
        prefix +
        'the client accepts multipart/mixed HTTP responses only without the ' +
        "'incrementalSpec=v0.2' parameter or with a different " +
        "'incrementalSpec' version, and Apollo Server only supports " +
        "'incrementalSpec=v0.2'." +
        suffix;
    } else {
      message =
        prefix +
        'the client does not accept multipart/mixed HTTP responses.' +
        suffix;
    }
    await closeAbandonedIncrementalResults(
      server.logger,
      graphQLResponse.body.subsequentResults,
    );
    throw new BadRequestError(message, {
      // Use 406 Not Accepted
      extensions: { http: { status: 406 } },
    });
  }

  graphQLResponse.http.headers.set(
    'content-type',
    'multipart/mixed; boundary="-"; incrementalSpec=v0.2',
  );
  return {
    ...graphQLResponse.http,
    body: {
      kind: 'chunked',
      asyncIterator: writeMultipartBody(
        graphQLResponse.body.initialResult,
        graphQLResponse.body.subsequentResults,
      ),
    },
  };
}

// An integration that can't send a chunked response (say, a serverless
// platform without streaming) is told to call `return()` on the body's
// iterator before it responds with its own error, so that the operation's
// `@stream` sources get closed. That has to work before the first `next()`,
// which rules out an `async function*` (see mapAsyncIterable): the subsequent
// results are mapped with mapAsyncIterable, and the initial result's chunk is
// put in front of them by a wrapper that forwards closing in the same way.
function writeMultipartBody(
  initialResult: FormattedInitialIncrementalExecutionResult,
  subsequentResults: AsyncIterable<FormattedSubsequentIncrementalExecutionResult>,
): AsyncGenerator<string, void, void> {
  // Note: we assume in this function that every result other than the last has
  // hasNext=true and the last has hasNext=false. That is, we choose which kind
  // of delimiter to place at the end of each block based on the contents of the
  // message, not the structure of the async iterator. This makes sense because
  // we want to write the delimiter as soon as each block is done (so the client
  // can parse it immediately) but we may not know whether a general async
  // iterator is finished until we do async work.
  return prependToAsyncIterable(
    `\r\n---\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(
      initialResult,
    )}\r\n---${initialResult.hasNext ? '' : '--'}\r\n`,
    mapAsyncIterable(
      subsequentResults,
      async (result) =>
        `content-type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(
          result,
        )}\r\n---${result.hasNext ? '' : '--'}\r\n`,
    ),
  );
}

// Yields `first`, then everything from `rest`. Closing it closes `rest`, even
// before the first `next()`.
function prependToAsyncIterable<T>(
  first: T,
  rest: AsyncGenerator<T, void, void>,
): AsyncGenerator<T, void, void> {
  let state: 'first' | 'rest' | 'done' = 'first';
  const prepended: AsyncGenerator<T, void, void> = {
    [Symbol.asyncIterator]: () => prepended,
    [Symbol.asyncDispose]: () => prepended.return().then(() => undefined),
    async next() {
      switch (state) {
        case 'first':
          state = 'rest';
          return { done: false, value: first };
        case 'rest':
          return rest.next();
        case 'done':
          return { done: true, value: undefined };
      }
    },
    return() {
      state = 'done';
      return rest.return();
    },
    throw(error) {
      state = 'done';
      return rest.throw(error);
    },
  };
  return prepended;
}

// See https://github.com/facebook/graphql/pull/384 for why
// errors comes first.
function orderExecutionResultFields(
  result: FormattedExecutionResult,
): FormattedExecutionResult {
  return {
    errors: result.errors,
    data: result.data,
    extensions: result.extensions,
  };
}

// The result of a curl does not appear well in the terminal, so we add an extra new line
export function prettyJSONStringify(value: FormattedExecutionResult) {
  return JSON.stringify(value) + '\n';
}

export function newHTTPGraphQLHead(status?: number): HTTPGraphQLHead {
  return {
    status,
    headers: new HeaderMap(),
  };
}

// Updates `target` with status code and headers from `source`. For now let's
// consider it undefined what happens if both have a status code set or both set
// the same header.
export function mergeHTTPGraphQLHead(
  target: HTTPGraphQLHead,
  source: HTTPGraphQLHead,
) {
  if (source.status) {
    target.status = source.status;
  }
  if (source.headers) {
    for (const [name, value] of source.headers) {
      // If source.headers contains non-lowercase header names, this will
      // catch that case as long as target.headers is a HeaderMap.
      target.headers.set(name, value);
    }
  }
}

// Called when an operation produced an incremental delivery response that we
// are about to reject rather than write. Execution has already happened, and
// graphql leaves the operation's `@stream` sources suspended until
// `subsequentResults` is consumed or returned. Nobody is going to consume it,
// so return it, which lets a resolver's async iterator run its cleanup (eg,
// close a database cursor). A cleanup that fails doesn't change the answer the
// client gets: log it and send the error anyway.
async function closeAbandonedIncrementalResults(
  logger: Logger,
  subsequentResults: { return(): Promise<unknown> },
) {
  try {
    await subsequentResults.return();
  } catch (error) {
    logger.warn(
      `Error while closing the incremental delivery results of an operation whose response was rejected: ${error}`,
    );
  }
}

import type { WithRequired } from '@apollo/utils.withrequired';
import cors from 'cors';
import bodyParser from 'body-parser';
import { parse as parseContentType } from 'content-type';
import http, { type IncomingMessage, type ServerResponse } from 'http';
import type { ListenOptions } from 'net';
import type { ApolloServer } from '../ApolloServer.js';
import type {
  BaseContext,
  ContextFunction,
  HTTPGraphQLRequest,
} from '../externalTypes/index.js';
import { ApolloServerPluginDrainHttpServer } from '../plugin/drainHttpServer/index.js';
import { urlForHttpServer } from '../utils/urlForHttpServer.js';
import { HeaderMap } from '../utils/HeaderMap.js';
import finalhandler from 'finalhandler';

export interface StandaloneServerContextFunctionArgument {
  req: IncomingMessage;
  res: ServerResponse;
}

export interface StartStandaloneServerOptions<TContext extends BaseContext> {
  context?: ContextFunction<
    [StandaloneServerContextFunctionArgument],
    TContext
  >;
}

// according to RFC8259, only UTF-8 is allowed in JSON text
// (see https://datatracker.ietf.org/doc/html/rfc8259#section-8.1)
// RFC 7159 also specifies that JSON could be UTF-16 or UTF-32,
// so we allow for that, too
const validCharset = /^utf-(8|((16|32)(le|be)?))$/i;

// Node has no API for parsing an HTTP request target as such, and the usual
// `new URL(req.url, base)` idiom misreads a path starting with `//` as a
// scheme-relative URL. None is needed. A request target is an absolute path
// (`/graphql?query=...`) or, rarely, an absolute URL, and a `?` cannot occur
// before the query in either form, so the query string runs from the first `?`
// to the end or to a `#` (clients are not supposed to send a fragment, but
// Node's parser lets one through). Everything else Node's parser might have
// let through that would complicate this (whitespace, control characters,
// bytes outside ASCII) it rejects with a 400 before we see the request.
function searchFromRequestUrl(url: string): string {
  const fragmentStart = url.indexOf('#');
  const target = fragmentStart === -1 ? url : url.slice(0, fragmentStart);
  const queryStart = target.indexOf('?');
  return queryStart === -1 ? '' : target.slice(queryStart);
}

export async function startStandaloneServer(
  server: ApolloServer<BaseContext>,
  options?: StartStandaloneServerOptions<BaseContext> & {
    listen?: ListenOptions;
  },
): Promise<{ url: string }>;
export async function startStandaloneServer<TContext extends BaseContext>(
  server: ApolloServer<TContext>,
  options: WithRequired<StartStandaloneServerOptions<TContext>, 'context'> & {
    listen?: ListenOptions;
  },
): Promise<{ url: string }>;
export async function startStandaloneServer<TContext extends BaseContext>(
  server: ApolloServer<TContext>,
  options?: StartStandaloneServerOptions<TContext> & { listen?: ListenOptions },
): Promise<{ url: string }> {
  const context = options?.context ?? (async () => ({}) as TContext);
  const corsHandler = cors();
  const jsonHandler = bodyParser.json({
    verify(req) {
      const charset =
        parseContentType(req.headers['content-type'] ?? '').parameters
          .charset || 'utf-8';
      if (!charset.match(validCharset)) {
        throw Object.assign(
          new Error(`unsupported charset "${charset.toUpperCase()}"`),
          {
            status: 415,
            name: 'UnsupportedMediaTypeError',
            charset,
            type: 'charset.unsupported',
          },
        );
      }
    },
    limit: '50mb',
  });
  const httpServer = http.createServer((req, res) => {
    const errorHandler = finalhandler(req, res, {
      // Use the same onerror as Express.
      onerror(err) {
        if (process.env.NODE_ENV !== 'test') {
          console.error(err.stack || err.toString());
        }
      },
    });

    corsHandler(req, res, (err) => {
      if (err) {
        errorHandler(err);
        return;
      }
      jsonHandler(req, res, (err) => {
        if (err) {
          errorHandler(err);
          return;
        }

        let httpGraphQLRequest: HTTPGraphQLRequest;
        try {
          const headers = new HeaderMap();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value !== undefined) {
              // Node headers can be an array or a single value. We join
              // multi-valued headers with `, ` just like the Fetch API's `Headers`
              // does. We assume that keys are already lower-cased (as per the Node
              // docs on IncomingMessage.headers) and so we don't bother to lower-case
              // them or combine across multiple keys that would lower-case to the
              // same value.
              headers.set(key, Array.isArray(value) ? value.join(', ') : value);
            }
          }

          // If the client goes away before we finish writing the response,
          // tell Apollo Server so that execution can stop early.
          const abortController = new AbortController();
          res.once('close', () => {
            if (!res.writableFinished) {
              abortController.abort();
            }
          });

          httpGraphQLRequest = {
            // Note that method and url are guaranteed to exist for IncomingMessages coming from Servers.
            method: req.method!.toUpperCase(),
            headers,
            search: searchFromRequestUrl(req.url!),
            body: 'body' in req ? req.body : undefined,
            signal: abortController.signal,
          };
        } catch (err) {
          errorHandler(err);
          return;
        }

        server
          .executeHTTPGraphQLRequest({
            httpGraphQLRequest,
            context: () => context({ req, res }),
          })
          .then(async (httpGraphQLResponse) => {
            for (const [key, value] of httpGraphQLResponse.headers) {
              res.setHeader(key, value);
            }
            res.statusCode = httpGraphQLResponse.status || 200;

            if (httpGraphQLResponse.body.kind === 'complete') {
              res.end(httpGraphQLResponse.body.string);
              return;
            }

            for await (const chunk of httpGraphQLResponse.body.asyncIterator) {
              res.write(chunk);
            }
            res.end();
          })
          .catch((err) => {
            errorHandler(err);
          });
      });
    });
  });

  server.addPlugin(
    ApolloServerPluginDrainHttpServer({ httpServer: httpServer }),
  );

  await server.start();

  const listenOptions = options?.listen ?? { port: 4000 };
  // Wait for server to start listening
  await new Promise<void>((resolve) => {
    httpServer.listen(listenOptions, resolve);
  });

  return { url: urlForHttpServer(httpServer) };
}

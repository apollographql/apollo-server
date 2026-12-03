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

// The request target is normally a path (`/graphql?query=...`), but it may also
// be an absolute URL (`http://host/graphql?query=...`); either way we only want
// its query string. A path is appended to a placeholder origin rather than
// resolved against it, because the WHATWG parser would otherwise read a path
// starting with `//` as a scheme-relative URL with an empty host. Node's HTTP
// parser accepts some request targets that are not valid URLs (for example
// `GET http://[ HTTP/1.1`); answer those with a 400 rather than letting the
// error propagate.
function searchFromRequestUrl(url: string): string {
  try {
    return url.startsWith('/')
      ? new URL(`http://localhost${url}`).search
      : new URL(url, 'http://localhost').search;
  } catch (err) {
    throw Object.assign(new Error('Invalid request URL'), {
      status: 400,
      cause: err,
    });
  }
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

// This file is adapted from the stoppable npm package:
// https://github.com/hunterloftis/stoppable
//
// We've ported it to TypeScript and made some further changes.
// Here's the license of the original code:
//
// The MIT License (MIT)
//
// Copyright (c) 2017 Hunter Loftis <hunter@hunterloftis.com>
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.

import http from 'http';
import https from 'https';
import fs from 'fs';
import { once } from 'events';
import { setTimeout as delay } from 'timers/promises';
import { Agent, request as undiciRequest } from 'undici';
import { Stopper } from '../../../plugin/drainHttpServer/stoppable.js';
import path from 'path';
import type { AddressInfo } from 'net';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import resolvable, { type Resolvable } from '../../../utils/resolvable.js';
// Only valid once the server has emitted 'listening'. (The servers below
// bind 127.0.0.1 explicitly, which makes `listen` resolve the host
// asynchronously, so `address()` is null until then.)
function port(s: http.Server) {
  return (s.address() as AddressInfo).port;
}

// Awaits a promise that is expected to reject, and returns its error.
async function failure(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  throw new Error('Expected promise to reject');
}

// An undici Agent (connection pool) plus whether requests through it should
// let the server keep the connection open afterwards.
interface TestAgent {
  dispatcher: Agent;
  keepAlive: boolean;
}

interface Response {
  status: number;
  // Resolves once the whole body has arrived; rejects if the connection closes
  // first.
  text(): Promise<string>;
}

// Sends a GET and resolves once the response headers arrive.
async function request(url: string, agent: TestAgent): Promise<Response> {
  const { statusCode, body } = await undiciRequest(url, {
    dispatcher: agent.dispatcher,
    headers: agent.keepAlive ? {} : { connection: 'close' },
  });
  const text = body.text();
  // Not every test reads the body, and a reset on an unread body must not
  // count as an unhandled rejection.
  text.catch(() => {});
  return { status: statusCode, text: () => text };
}

interface SchemeInfo {
  agent: (opts?: { keepAlive?: boolean }) => TestAgent;
  server: (handler?: http.RequestListener) => http.Server;
}

const agents: Agent[] = [];
afterEach(async () => {
  await Promise.all(agents.map((a) => a.destroy()));
  agents.length = 0;
});

function testAgent(
  keepAlive: boolean,
  connect?: { rejectUnauthorized: boolean },
): TestAgent {
  const dispatcher = new Agent({ connect });
  agents.push(dispatcher);
  return { dispatcher, keepAlive };
}

const schemes: Record<string, SchemeInfo> = {
  http: {
    agent: ({ keepAlive = false } = {}) => testAgent(keepAlive),
    server: (handler) =>
      http.createServer(handler || ((_req, res) => res.end('hello'))),
  },
  https: {
    agent: ({ keepAlive = false } = {}) =>
      testAgent(keepAlive, { rejectUnauthorized: false }),
    server: (handler) =>
      https.createServer(
        {
          key: fs.readFileSync(
            path.join(import.meta.dirname, 'stoppable', 'fixture.key'),
          ),
          cert: fs.readFileSync(
            path.join(import.meta.dirname, 'stoppable', 'fixture.cert'),
          ),
        },
        handler || ((_req, res) => res.end('hello')),
      ),
  },
};

Object.keys(schemes).forEach((schemeName) => {
  const scheme = schemes[schemeName];

  describe(`${schemeName}.Server`, function () {
    describe('.close()', () => {
      let server: http.Server;

      beforeEach(function () {
        server = scheme.server();
      });

      it('without keep-alive connections', async () => {
        let closed = 0;
        server.on('close', () => closed++);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const p = port(server);
        const res1 = await request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent(),
        );
        const text1 = await res1.text();
        expect(text1).toBe('hello');
        server.close();
        const err = await failure(
          request(`${schemeName}://127.0.0.1:${p}`, scheme.agent()),
        );
        expect(err.code).toMatch(/ECONNREFUSED/);
        expect(closed).toBe(1);
      });

      it('with keep-alive connections', async () => {
        let closed = 0;

        server.on('close', () => closed++);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const p = port(server);
        const res1 = await request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent({ keepAlive: true }),
        );
        const text1 = await res1.text();
        expect(text1).toBe('hello');
        server.close();
        const err = await failure(
          request(
            `${schemeName}://127.0.0.1:${p}`,
            scheme.agent({ keepAlive: true }),
          ),
        );
        expect(err.code).toMatch(/ECONNREFUSED/);

        // Node 19 (http) and 20.4+ (https) more aggressively close idle
        // connections. `Stopper` is no longer needed for the purpose of closing
        // idle connections in these versions. However, `Stopper` _is_ still
        // useful for gracefully finishing in-flight requests within the timeout
        // (and aborting requests beyond the timeout).
        expect(closed).toBe(1);
      });

      it('with unfinished requests', async () => {
        const server = scheme.server(async (_req, res) => {
          res.writeHead(200);
          res.write('hi'); // note lack of end()!
        });
        // The server will prevent itself from closing while the connection
        // remains open (default no timeout). This will close the connection
        // after 100ms so the test can finish.
        server.setTimeout(100);

        server.listen(0, '127.0.0.1');

        await once(server, 'listening');

        const p = port(server);

        const response = await request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent({ keepAlive: true }),
        );
        // ensure we got the headers, etc.
        expect(response.status).toBe(200);

        server.close();
        await once(server, 'close');

        try {
          await response.text();
        } catch (e: any) {
          expect(e.code).toBe('UND_ERR_SOCKET');
        }
        // ensure the expectation in the catch block is reached (+ the one above)
        expect.assertions(2);
      }, 35000);
    });

    describe('Stopper', function () {
      it('without keep-alive connections', async () => {
        let closed = 0;
        const server = scheme.server();
        const stopper = new Stopper(server);

        server.on('close', () => closed++);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const p = port(server);
        const res1 = await request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent(),
        );
        const text1 = await res1.text();
        expect(text1).toBe('hello');
        const gracefully = await stopper.stop();
        const err = await failure(
          request(`${schemeName}://127.0.0.1:${p}`, scheme.agent()),
        );
        expect(err.code).toMatch(/ECONNREFUSED/);
        expect(closed).toBe(1);
        expect(gracefully).toBe(true);
      });

      it('with idle keep-alive connections', async () => {
        let closed = 0;
        const server = scheme.server();
        const stopper = new Stopper(server);

        server.on('close', () => closed++);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const p = port(server);
        const res1 = await request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent({ keepAlive: true }),
        );
        const text1 = await res1.text();
        expect(text1).toBe('hello');
        const gracefully = await stopper.stop();
        const err = await failure(
          request(
            `${schemeName}://127.0.0.1:${p}`,
            scheme.agent({ keepAlive: true }),
          ),
        );
        expect(err.code).toMatch(/ECONNREFUSED/);

        expect(closed).toBe(1);
        expect(gracefully).toBe(true);

        expect(stopper['requestCountPerSocket'].size).toBe(0);
      });
    });

    it('with unfinished requests', async () => {
      const server = scheme.server((_req, res) => {
        res.writeHead(200);
        res.write('hi'); // note lack of end()!
      });
      const stopper = new Stopper(server);
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const p = port(server);
      // Send two requests and wait to receive headers.
      await Promise.all([
        request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent({ keepAlive: true }),
        ),
        request(
          `${schemeName}://127.0.0.1:${p}`,
          scheme.agent({ keepAlive: true }),
        ),
      ]);
      let closeCalled: boolean = false;
      const closeEventPromise = once(server, 'close').then(() => {
        closeCalled = true;
      });
      const abortController = new AbortController();
      let gracefully: boolean | null = null;
      const stopPromise = stopper
        .stop(abortController.signal)
        .then((stopReturn) => {
          gracefully = stopReturn;
        });

      // Wait a while (number chosen here is arbitrary). Stopping should not have happened yet.
      await delay(500);
      expect(closeCalled).toBe(false);
      expect(gracefully).toBeNull();

      // Now abort it; this should be sufficient for the two promises above to
      // resolve.
      abortController.abort();
      await stopPromise;
      await closeEventPromise;
      expect(closeCalled).toBe(true);
      expect(gracefully).toBe(false);
      // It takes a moment for the `finish` events to happen. Loop waiting for
      // them to finish and update this data structure (if it never happens,
      // we'll get a test timeout, which is the failure we want).
      while (stopper['requestCountPerSocket'].size > 0) {
        await delay(20);
      }
    });

    // Regression test for #8222. Node can emit a response's 'finish' after its
    // socket's 'close': `res.end()` with no data on a response whose headers
    // were already sent emits 'finish' on the next tick even if the socket is
    // gone. The 'finish' handler used to re-insert the socket into the map
    // after the 'close' listener had removed it, leaking it forever.
    it('with responses that finish after their socket closed', async () => {
      const ended: Promise<void>[] = [];
      const server = scheme.server((req, res) => {
        res.writeHead(200, { 'content-length': 5 });
        res.write('hello');
        // Like a server-side timeout would.
        setTimeout(() => req.socket.destroy(), 50);
        ended.push(
          new Promise<void>((resolve) =>
            setTimeout(() => {
              res.end();
              resolve();
            }, 150),
          ),
        );
      });
      const stopper = new Stopper(server);
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const p = port(server);
      const responses = await Promise.all(
        [1, 2, 3].map(() =>
          request(
            `${schemeName}://127.0.0.1:${p}`,
            scheme.agent({ keepAlive: true }),
          ),
        ),
      );
      for (const r of responses) {
        expect(await r.text()).toBe('hello');
      }
      await Promise.all(ended);
      // Every socket has closed and every response has finished; nothing may
      // still be tracked.
      expect(stopper['requestCountPerSocket'].size).toBe(0);
      const gracefully = await stopper.stop(AbortSignal.timeout(5000));
      expect(gracefully).toBe(true);
    });

    it('with requests in-flight', async () => {
      const barriers: Record<string, Resolvable<void>> = {
        b250: resolvable(),
        b500: resolvable(),
      };
      const server = scheme.server((req, res) => {
        res.writeHead(200);
        res.write('hello');
        barriers[req.url!.slice(1)].then(() => res.end('world'));
      });
      const stopper = new Stopper(server);

      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const p = port(server);
      const res = await Promise.all([
        request(
          `${schemeName}://127.0.0.1:${p}/b250`,
          scheme.agent({ keepAlive: true }),
        ),
        request(
          `${schemeName}://127.0.0.1:${p}/b500`,
          scheme.agent({ keepAlive: true }),
        ),
      ]);
      let closeCalled: boolean = false;
      const closeEventPromise = once(server, 'close').then(() => {
        closeCalled = true;
      });
      let gracefully: boolean | null = null;
      const stopPromise = stopper.stop().then((stopReturn) => {
        gracefully = stopReturn;
      });

      // Wait a while. Stopping should not have happened yet,
      await delay(250);
      expect(closeCalled).toBe(false);
      expect(gracefully).toBeNull();

      // Let the first request resolve and wait a bit more. Stopping should
      // still not have happened.
      barriers.b250.resolve();
      await delay(250);
      expect(closeCalled).toBe(false);
      expect(gracefully).toBeNull();

      // Let the second request resolve. Then things should stop properly.
      barriers.b500.resolve();
      await closeEventPromise;
      await stopPromise;
      expect(closeCalled).toBe(true);
      expect(gracefully).toBe(true);

      const bodies = await Promise.all(res.map((r) => r.text()));
      expect(bodies).toStrictEqual(['helloworld', 'helloworld']);
    });

    if (schemeName === 'http') {
      it('with in-flights finishing before grace period ends', async () => {
        let stopper: Stopper;
        const killServerBarrier = resolvable();
        const server = http.createServer(async (_, res) => {
          res.writeHead(200);
          res.write('hello');

          await killServerBarrier;
          res.end('world');
          await stopper.stop();
        });
        stopper = new Stopper(server);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const p = port(server);

        const res = await request(
          `${schemeName}://127.0.0.1:${p}/`,
          scheme.agent({ keepAlive: true }),
        );
        let gotBody = false;
        const bodyPromise = res.text().then((body: string) => {
          gotBody = true;
          return body;
        });

        // Wait a while. We shouldn't have finished reading the response yet.
        await delay(250);
        expect(gotBody).toBe(false);

        // Tell the server that its request should finish.
        killServerBarrier.resolve();

        const body = await bodyPromise;
        expect(gotBody).toBe(true);
        expect(body).toBe('helloworld');

        // Wait for server to close.
        await once(server, 'close');
      });
    }
  });
});

// This file is adapted from the stoppable npm package:
// https://github.com/hunterloftis/stoppable
//
// We've ported it to TypeScript and simplified the API and fixed some bugs.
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

import type http from 'http';
import https from 'https';
import type { Socket } from 'net';

// This tracks connections and their in-flight requests itself rather than
// using Node's `server.closeIdleConnections()` (other than the call that
// `server.close()` makes on its own, which we can't avoid). That method
// considers a response finished as soon as `end()` has been called, even if
// its data is still queued on the socket, and destroys the connection anyway,
// truncating the response: https://github.com/nodejs/node/issues/67910. If
// that is fixed in every Node version we support, this class could be replaced
// with `server.close()` plus `closeIdleConnections()` after each completed
// response and `closeAllConnections()` once the grace period ends. If
// https://github.com/nodejs/node/pull/66000 (which makes `server.close()`
// itself close busy connections once their last response finishes) also
// lands, even that sweep becomes unnecessary: ApolloServerPluginDrainHttpServer
// could just call `server.close()` and `closeAllConnections()` when the grace
// period ends, and this class could go away entirely.
export class Stopper {
  private requestCountPerSocket = new Map<Socket, number>();
  private stopped = false;

  constructor(private server: http.Server | https.Server) {
    // Keep a number in requestCountPerSocket for each current connection.
    server.on(
      server instanceof https.Server ? 'secureConnection' : 'connection',
      (socket: Socket) => {
        this.requestCountPerSocket.set(socket, 0);
        socket.once('close', () => this.requestCountPerSocket.delete(socket));
      },
    );

    // Track how many HTTP requests are active on the socket. We only track
    // sockets whose 'connection' event we saw above; a socket missing from the
    // map is one we never tracked, or one that has already closed (its 'close'
    // listener removed it). Either way, inserting it here would leave an entry
    // with no 'close' listener to remove it, so the socket would be retained
    // for the life of the process.
    server.on(
      'request',
      (req: http.IncomingMessage, res: http.ServerResponse) => {
        const count = this.requestCountPerSocket.get(req.socket);
        if (count === undefined) {
          return;
        }
        this.requestCountPerSocket.set(req.socket, count + 1);
        res.once('finish', () => {
          // Node can emit 'finish' after the socket has already closed (for
          // example, when `res.end()` is called with no data on a response
          // whose headers were sent before the client went away), in which
          // case the entry is already gone and must not be re-created.
          const count = this.requestCountPerSocket.get(req.socket);
          if (count === undefined) {
            return;
          }
          const pending = count - 1;
          this.requestCountPerSocket.set(req.socket, pending);
          // If we're in the process of stopping and it's gone idle, close the
          // socket.
          if (this.stopped && pending === 0) {
            req.socket.end();
          }
        });
      },
    );
  }

  async stop(hardDestroyAbortSignal?: AbortSignal): Promise<boolean> {
    let gracefully = true;

    // In the off-chance that we are calling `stop` directly from within the
    // HTTP server's request handler (and so we haven't gotten to the
    // `connection` event yet), wait a moment so that `connection` can be called
    // and this request can actually count.
    await new Promise<void>((resolve) => setImmediate(resolve));
    this.stopped = true;

    // When told to, hard-destroy everything.
    const onAbort = () => {
      gracefully = false;
      this.requestCountPerSocket.forEach((_, socket) => socket.end());
      // (FYI, this setImmediate was cargo-culted from the original
      // implementation, but we don't understand why it's here.)
      setImmediate(() => {
        this.requestCountPerSocket.forEach((_, socket) => socket.destroy());
      });
    };
    hardDestroyAbortSignal?.addEventListener('abort', onAbort);

    // Close the server and create a Promise that resolves when all connections
    // are closed. Note that we ignore any error from `close` here.
    const closePromise = new Promise<void>((resolve) =>
      this.server.close(() => {
        hardDestroyAbortSignal?.removeEventListener('abort', onAbort);
        resolve();
      }),
    );

    // Immediately close any idle sockets.
    this.requestCountPerSocket.forEach((requests, socket) => {
      if (requests === 0) socket.end();
    });

    // Wait for all connections to be closed.
    await closePromise;

    return gracefully;
  }
}

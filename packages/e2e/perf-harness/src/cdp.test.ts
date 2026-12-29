//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, expect, test } from 'vitest';
import { WebSocketServer } from 'ws';

import { Cdp } from './cdp.ts';

describe('Cdp', () => {
  let server: WebSocketServer | undefined;
  afterEach(() => {
    server?.close();
  });

  test('a request to a session that detaches fails, and one to another session goes on', async () => {
    const listening = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    server = listening;
    await new Promise<void>((resolve) => listening.once('listening', () => resolve()));
    listening.on('connection', (connection) => {
      connection.on('message', (data) => {
        const { id, sessionId } = JSON.parse(data.toString());
        // Chrome answers nothing for a worker that ended while a command was on its way.
        if (sessionId === 'ended') {
          connection.send(JSON.stringify({ method: 'Target.detachedFromTarget', params: { sessionId } }));
        } else {
          connection.send(JSON.stringify({ id, sessionId, result: { ok: true } }));
        }
      });
    });
    const address = listening.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const cdp = await Cdp.connect(`ws://127.0.0.1:${port}/`);
    try {
      const ended = expect(cdp.session('ended').send('Profiler.stop')).rejects.toThrow('CDP session detached');
      await expect(cdp.session('running').send('Profiler.stop')).resolves.toEqual({ ok: true });
      await ended;
    } finally {
      cdp.close();
    }
  });
});

//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { type Server, createServer } from 'node:http';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as ServiceEndpoint from '@dxos/compute/ServiceEndpoint';
import * as EffectEx from '@dxos/effect/EffectEx';
import { QaService } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { QaConnector } from './connector.ts';

const TOKEN = 'test-token';

const endpoint = ServiceEndpoint.serve(QaService.Contract, {
  ...makeMemoryClient(seedReports()),
  pushReport: ({ id }) => Effect.succeed({ id, tests: 0, duplicate: false }),
});

describe('QaConnector', () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = createServer(async (incoming, outgoing) => {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) {
        chunks.push(chunk);
      }
      const response =
        incoming.headers.authorization === `Bearer ${TOKEN}`
          ? await EffectEx.runPromise(
              endpoint(
                new Request(new URL(incoming.url ?? '/', 'http://localhost'), {
                  method: incoming.method,
                  body: Buffer.concat(chunks),
                }),
              ),
            )
          : ServiceEndpoint.failure('unauthorized', 'No such token.');
      outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('The test server has no port.');
    }
    url = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const validate = (values: { url: string; token: string }) => {
    const { credentialForm } = QaConnector;
    if (!credentialForm?.onValidate) {
      throw new Error('The connector has no form to validate.');
    }
    return Effect.runPromiseExit(credentialForm.onValidate({ values, connector: QaConnector }));
  };

  test('a token the service takes is accepted, with space around it', async ({ expect }) => {
    expect(Exit.isSuccess(await validate({ url: ` ${url} `, token: ` ${TOKEN}\n` }))).toBe(true);
  });

  test('a wrong token, an address with no service and a non-address are refused with the reason', async ({
    expect,
  }) => {
    expect(String(await validate({ url, token: 'wrong' }))).toContain('refused the token');
    expect(String(await validate({ url: 'http://127.0.0.1:1', token: TOKEN }))).toContain('could not be reached');
    expect(String(await validate({ url: 'qa', token: TOKEN }))).toContain('not a web address');
  });
});

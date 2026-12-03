//
// Copyright 2026 DXOS.org
//

import * as acp from '@agentclientprotocol/sdk';
import { createWebSocketStream } from '@agentclientprotocol/sdk/experimental/ws-client';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, test } from 'vitest';
import { WebSocket } from 'ws';

import * as Protocol from '../agents/Protocol.ts';
import type * as AgentSpec from './AgentSpec.ts';
import { type AgentServer, serve } from './server.ts';

const TOKEN = 'a'.repeat(48);
const FAKE_AGENT = fileURLToPath(new URL('../agents/testing/fake-agent-subprocess.ts', import.meta.url));

const agents: AgentSpec.AgentSpec[] = [
  { id: 'fake', entry: FAKE_AGENT, executable: { name: 'node', versionArgs: ['--version'] } },
  { id: 'missing', entry: FAKE_AGENT, executable: { name: 'no-such-tool-anywhere', versionArgs: ['--version'] } },
  {
    id: 'signed-in',
    entry: FAKE_AGENT,
    executable: { name: 'node', versionArgs: ['--version'] },
    credential: { env: 'DX_TEST_CREDENTIAL' },
  },
];

describe('agent helper', () => {
  let server: AgentServer;
  let workdir: string;

  beforeEach(async () => {
    workdir = await mkdtemp(join(tmpdir(), 'dx-agent-'));
    server = await serve({
      token: TOKEN,
      agents,
      path: [dirname(process.execPath), '/usr/bin', '/opt/homebrew/bin'],
      worktrees: join(workdir, 'worktrees'),
    });
  });

  afterEach(async () => {
    await server.close();
    await rm(workdir, { recursive: true, force: true });
  });

  const get = (path: string, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { authorization: `Bearer ${TOKEN}`, ...headers } });

  const connect = (options: { token?: string; cwd?: string } = {}) => {
    const url = Protocol.acpUrl({ port: server.port, agent: 'fake', cwd: options.cwd ?? workdir });
    return acp.client({ name: 'test' }).connect(
      createWebSocketStream(url, {
        protocols: [Protocol.SUBPROTOCOL, Protocol.tokenProtocol(options.token ?? TOKEN)],
        WebSocket,
      }),
    );
  };

  test('reports which agents can run', async ({ expect }) => {
    const response = await get(Protocol.AGENTS_PATH);
    expect(response.status).toBe(200);
    const statuses: Protocol.AgentStatus[] = await response.json();
    expect(statuses).toEqual([
      { id: 'fake', available: true, version: process.version },
      { id: 'missing', available: false, reason: 'no-such-tool-anywhere is not installed' },
      { id: 'signed-in', available: true, version: process.version },
    ]);
  });

  test('refuses a request without the token, or for another host', async ({ expect }) => {
    expect((await get(Protocol.AGENTS_PATH, { authorization: 'Bearer wrong' })).status).toBe(401);

    // `fetch` will not send a forged Host header, which is exactly what a DNS-rebinding page does.
    const status = await new Promise<number | undefined>((resolve, reject) => {
      request(
        {
          host: '127.0.0.1',
          port: server.port,
          path: Protocol.AGENTS_PATH,
          headers: { host: 'evil.example:80', authorization: `Bearer ${TOKEN}` },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      )
        .on('error', reject)
        .end();
    });
    expect(status).toBe(403);
  });

  test('serves worktrees: ensure, list and remove', async ({ expect }) => {
    const repository = join(workdir, 'repo');
    await mkdir(repository);
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repository });
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init'],
      {
        cwd: repository,
      },
    );
    const call = (method: string, path: string, body?: unknown) =>
      fetch(`http://127.0.0.1:${server.port}${path}`, {
        method,
        headers: { 'authorization': `Bearer ${TOKEN}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    const created = await call('POST', Protocol.WORKTREES_PATH, { repository, key: 'k1', branch: 'composer/k1' });
    expect(created.status).toBe(200);
    expect(await created.json()).toEqual({ key: 'k1', path: join(workdir, 'worktrees', 'k1'), branch: 'composer/k1' });
    expect((await (await call('GET', Protocol.WORKTREES_PATH)).json()).map(({ key }: { key: string }) => key)).toEqual([
      'k1',
    ]);
    expect((await call('POST', Protocol.WORKTREES_PATH, { repository })).status).toBe(400);
    expect(await (await call('DELETE', `${Protocol.WORKTREES_PATH}?key=k1`)).json()).toEqual({ outcome: 'removed' });
  });

  test('relays an ACP session to the agent process', async ({ expect }) => {
    const updates: string[] = [];
    const connection = acp
      .client({ name: 'test' })
      .onNotification(acp.methods.client.session.update, ({ params }) => {
        if (params.update.sessionUpdate === 'agent_message_chunk' && params.update.content.type === 'text') {
          updates.push(params.update.content.text);
        }
      })
      .connect(
        createWebSocketStream(Protocol.acpUrl({ port: server.port, agent: 'fake', cwd: workdir }), {
          protocols: [Protocol.SUBPROTOCOL, Protocol.tokenProtocol(TOKEN)],
          WebSocket,
        }),
      );

    await connection.agent.request(acp.methods.agent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientCapabilities: {},
    });
    const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
      cwd: workdir,
      mcpServers: [],
    });
    const response = await connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'hi' }],
    });

    expect(response.stopReason).toBe('end_turn');
    expect(updates.join('')).toBe('echo: hi');
    connection.close();
  });

  /** Runs one turn of `prompt` on `agent` and returns the agent's reply. */
  const ask = async (agent: string, prompt: string, credential?: string) => {
    let reply = '';
    const connection = acp
      .client({ name: 'test' })
      .onNotification(acp.methods.client.session.update, ({ params }) => {
        if (params.update.sessionUpdate === 'agent_message_chunk' && params.update.content.type === 'text') {
          reply += params.update.content.text;
        }
      })
      .connect(
        createWebSocketStream(Protocol.acpUrl({ port: server.port, agent, cwd: workdir }), {
          protocols: [
            Protocol.SUBPROTOCOL,
            Protocol.tokenProtocol(TOKEN),
            ...(credential === undefined ? [] : [Protocol.credentialProtocol(credential)]),
          ],
          WebSocket,
        }),
      );
    try {
      await connection.agent.request(acp.methods.agent.initialize, {
        protocolVersion: acp.PROTOCOL_VERSION,
        clientCapabilities: {},
      });
      const { sessionId } = await connection.agent.request(acp.methods.agent.session.new, {
        cwd: workdir,
        mcpServers: [],
      });
      await connection.agent.request(acp.methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: 'text', text: prompt }],
      });
      return reply;
    } finally {
      connection.close();
    }
  };

  test('lends a credential to an agent whose spec takes one, through its environment', async ({ expect }) => {
    expect(await ask('signed-in', 'env:DX_TEST_CREDENTIAL', 'sk-ant-oat01-test_Token-1')).toBe(
      'echo: sk-ant-oat01-test_Token-1',
    );
    expect(await ask('signed-in', 'env:DX_TEST_CREDENTIAL')).toBe('echo: <unset>');
  });

  test('refuses a credential for an agent whose spec takes none', async ({ expect }) => {
    await expect(ask('fake', 'hi', 'sk-ant-oat01-test')).rejects.toThrow();
  });

  test('refuses a socket with the wrong token or a missing directory', async ({ expect }) => {
    for (const options of [{ token: 'b'.repeat(48) }, { cwd: join(workdir, 'missing') }]) {
      const connection = connect(options);
      await expect(
        connection.agent.request(acp.methods.agent.initialize, {
          protocolVersion: acp.PROTOCOL_VERSION,
          clientCapabilities: {},
        }),
      ).rejects.toThrow();
      connection.close();
    }
  });
});

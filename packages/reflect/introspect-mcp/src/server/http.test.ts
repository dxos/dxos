//
// Copyright 2026 DXOS.org
//

// End-to-end HTTP integration test: boots the CLI as a subprocess in --http
// mode, connects via the SDK's StreamableHTTPClientTransport, exercises tool
// calls. Catches transport-specific failures (auth handling, body parsing,
// session semantics) that the stdio test can't.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, test } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
// cli.ts lives at src/cli.ts (kept at the package's public entry path so
// .mcp.json / moon tasks / scripts can keep referencing it unchanged).
const CLI_PATH = join(__dirname, '..', 'cli.ts');
const FIXTURE_ROOT = join(__dirname, '..', '..', '..', 'introspect', 'src', '__fixtures__');

// Force IPv4 — `localhost` resolves to ::1 first on Linux containers, which
// breaks fetch() if the server bound to 127.0.0.1 (or vice versa).
const HOST = '127.0.0.1';

describe('http integration', () => {
  let serverProcess: ReturnType<typeof spawn>;
  let client: Client;

  beforeAll(async () => {
    const tsx = join(FIXTURE_ROOT, '..', '..', '..', '..', '..', 'node_modules', '.bin', 'tsx');
    serverProcess = spawn(
      tsx,
      ['--conditions=source', CLI_PATH, '--root', FIXTURE_ROOT, '--http', '0', '--host', HOST],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    // The server picks a free port and names it in its "HTTP server listening" line on stderr.
    const url = await new Promise<string>((resolveListen, rejectListen) => {
      let output = '';
      const timer = setTimeout(() => rejectListen(new Error(`server did not start within 30s: ${output}`)), 30_000);
      serverProcess.stderr?.on('data', (chunk: Buffer) => {
        output += chunk.toString();
        const listening = output.match(/HTTP server listening on (\S+)\n/)?.[1];
        if (listening) {
          clearTimeout(timer);
          resolveListen(listening);
        }
      });
      serverProcess.once('error', rejectListen);
      serverProcess.once('exit', (code) => {
        clearTimeout(timer);
        rejectListen(new Error(`server exited with code ${code}: ${output}`));
      });
    });

    const transport = new StreamableHTTPClientTransport(new URL(url));
    client = new Client({ name: 'http-probe', version: 'test' }, { capabilities: {} });
    await client.connect(transport);
  }, 60_000);

  afterAll(async () => {
    await client?.close().catch(() => undefined);
    serverProcess?.kill('SIGTERM');
  });

  test('subprocess starts in HTTP mode and lists every registered tool', async ({ expect }) => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'find_symbol',
      'get_package',
      'get_symbol',
      'list_capabilities',
      'list_idioms',
      'list_operations',
      'list_packages',
      'list_plugins',
      'list_schemas',
      'list_surfaces',
      'list_symbols',
    ]);
  });

  test('list_packages round-trips JSON-RPC over HTTP', async ({ expect }) => {
    const result = (await client.callTool({ name: 'list_packages', arguments: {} })) as {
      content: Array<{ type: string; text?: string }>;
    };
    const text = result.content.find((c) => c.type === 'text')?.text ?? '';
    const payload = JSON.parse(text) as { data: Array<{ name: string }> };
    expect(payload.data.map((p) => p.name)).toContain('@fixture/pkg-a');
  });
});

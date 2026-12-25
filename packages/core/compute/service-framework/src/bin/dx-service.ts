#!/usr/bin/env node
//
// Copyright 2026 DXOS.org
//

import { parseArgs } from 'node:util';

import * as ServiceBuild from '../ServiceBuild.ts';
import * as ServicePublish from '../ServicePublish.ts';
import * as ServiceSimulator from '../ServiceSimulator.ts';

const USAGE = `dx-service <command> [options]

  build    [--dir .] [--version x.y.z]                        Build to dist/service.
  dev      [--dir .] [--port 8790]                            Build and host locally (Miniflare + Worker Loader).
  publish  [--dir .] --edge-url <url> [--channel c] [--dry-run]  Build and upload to EDGE's registry.
  list     --edge-url <url> [--contract <key>]                List published services.
  call     <contract> <method> [json] [--dir .] | [--edge-url <url> [--service <key>]]
                                                              Call a method locally, or through EDGE.

The token for publish and call is read from DX_HUB_API_KEY or DX_API_TOKEN.`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    'dir': { type: 'string', default: '.' },
    'version': { type: 'string' },
    'port': { type: 'string' },
    'edge-url': { type: 'string' },
    'channel': { type: 'string' },
    'contract': { type: 'string' },
    'service': { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'help': { type: 'boolean', default: false },
  },
});

const token = process.env.DX_HUB_API_KEY ?? process.env.DX_API_TOKEN;

const requireEdgeUrl = (): string => {
  if (!values['edge-url']) {
    throw new Error('--edge-url is required.');
  }
  return values['edge-url'];
};

const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));

const main = async (): Promise<void> => {
  const [command, ...rest] = positionals;
  switch (command) {
    case 'build': {
      const build = await ServiceBuild.build(values.dir, { version: values.version });
      print({ out: `${build.dir}/${ServiceBuild.OUT_DIR}`, manifest: build.manifest });
      return;
    }
    case 'dev': {
      const simulator = await ServiceSimulator.run(values.dir, {
        version: values.version,
        port: values.port ? Number(values.port) : 8790,
      });
      console.log(
        `${simulator.manifest.service.key}@${simulator.manifest.version} answers POST ${simulator.url}<contract>/<method>`,
      );
      process.on('SIGINT', () => void simulator[Symbol.asyncDispose]().then(() => process.exit(0)));
      return;
    }
    case 'publish': {
      const build = await ServiceBuild.build(values.dir, { version: values.version });
      if (values['dry-run']) {
        print({ manifest: build.manifest, files: build.files.map((file) => file.path) });
        return;
      }
      print(await ServicePublish.publish(build, { edgeUrl: requireEdgeUrl(), channel: values.channel, token }));
      return;
    }
    case 'list': {
      print(await ServicePublish.list(requireEdgeUrl(), { contract: values.contract }));
      return;
    }
    case 'call': {
      const [contract, method, json = 'null'] = rest;
      if (!contract || !method) {
        throw new Error('call takes <contract> <method> [json].');
      }
      const payload: unknown = JSON.parse(json);
      if (values['edge-url']) {
        print(
          await ServicePublish.transport(values['edge-url'], { service: values.service, token })({
            contract,
            method,
            payload,
          }),
        );
        return;
      }
      const simulator = await ServiceSimulator.run(values.dir, { version: values.version });
      try {
        print(await simulator.transport({ contract, method, payload }));
      } finally {
        await simulator[Symbol.asyncDispose]();
      }
      return;
    }
    default:
      console.log(USAGE);
      process.exitCode = command && !values.help ? 1 : 0;
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

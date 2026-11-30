//
// Copyright 2025 DXOS.org
//

import { Miniflare, Request } from 'miniflare';

import { type Context, Resource } from '@dxos/context';
import { type EdgeEnvelope, type SerializedError } from '@dxos/protocols';

export type InvokeResult =
  | {
      _kind: 'success';
      result: unknown;
    }
  | {
      _kind: 'error';
      error: SerializedError;
    };

export type FunctionWorkerOptions = {
  mainModule: string;
  modules: {
    [filename: string]: {
      contents: Uint8Array<ArrayBuffer>;
      contentType: string;
    };
  };
};

export const makeJsModule = (source: string) => ({
  contentType: 'application/javascript',
  contents: new TextEncoder().encode(source),
});

export class FunctionWorker extends Resource {
  #miniflare: Miniflare;

  constructor(opts: FunctionWorkerOptions) {
    super();
    if (!opts.modules[opts.mainModule]) {
      throw new Error(`Main module not found: ${opts.mainModule}`);
    }

    const modules: MiniflareModule[] = Object.entries(opts.modules).map(([filename, mod]) => {
      switch (mod.contentType) {
        case 'application/javascript':
          return {
            type: 'ESModule' as const,
            path: filename,
            contents: mod.contents,
          };
        case 'application/wasm':
          return {
            type: 'CompiledWasm' as const,
            path: filename,
            contents: mod.contents,
          };
        default:
          throw new Error(`Unsupported content type: ${mod.contentType}`);
      }
    });

    modules.sort((a, b) => (a.path === opts.mainModule ? -1 : 1));

    // Matches the dynamic worker EDGE's compute-service builds for a `WORKER_LOADER` function.
    this.#miniflare = new Miniflare({
      modules,
      compatibilityDate: '2025-11-13',
      compatibilityFlags: ['nodejs_compat', 'nodejs_als', 'no_handle_cross_request_promise_resolution'],
    });
  }

  protected override async _close(_ctx: Context): Promise<void> {
    await this.#miniflare.dispose();
  }

  async invoke(input: unknown): Promise<InvokeResult> {
    const request = new Request('http://functions.dxos.internal/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Edge-Env': 'test',
      },
      body: JSON.stringify({ data: input }),
    });
    const response = await this.#miniflare.dispatchFetch(request);
    try {
      const envelope = (await response.clone().json()) as EdgeEnvelope<unknown>;
      if (envelope.success) {
        return { _kind: 'success', result: envelope.data };
      }
      return {
        _kind: 'error',
        error: envelope.error ?? {
          message: envelope.message,
        },
      };
    } catch (err) {
      return {
        _kind: 'error',
        error: {
          message: (await response.text()).slice(0, 1024),
        },
      };
    }
  }
}

type MiniflareModule = {
  type: 'ESModule' | 'CommonJS' | 'Text' | 'Data' | 'CompiledWasm' | 'PythonModule' | 'PythonRequirement';
  path: string;
  contents?: string | Uint8Array<ArrayBuffer> | undefined;
};

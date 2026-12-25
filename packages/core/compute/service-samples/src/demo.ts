//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as esbuild from 'esbuild';
import { Miniflare } from 'miniflare';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as EffectEx from '@dxos/effect/EffectEx';
import * as ServiceBuild from '@dxos/service-framework/ServiceBuild';
import * as ServiceLocal from '@dxos/service-framework/ServiceLocal';
import * as ServiceSimulator from '@dxos/service-framework/ServiceSimulator';

import { TextStats } from './contract.ts';
import { SERVICES } from './index.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** What one flavour answered for one text. */
export type Answer = {
  readonly flavour: string;
  readonly host: string;
  readonly result?: { readonly words: number; readonly characters: number; readonly by: string };
  readonly error?: string;
};

/**
 * Stands in for the author of the external service deploying their worker under their own account: it is a worker of
 * its own, which EDGE (here the simulator) reaches only over HTTPS.
 */
const deployExternal = async (): Promise<{ url: string; dispose: () => Promise<void> }> => {
  const { outputFiles } = await esbuild.build({
    entryPoints: [join(ROOT, SERVICES.external, 'deployed/worker.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    conditions: ['source', 'workerd', 'worker', 'browser', 'import', 'default'],
    mainFields: ['module', 'main'],
    logLevel: 'silent',
  });
  const miniflare = new Miniflare({
    name: 'text-stats-external',
    modules: true,
    script: outputFiles[0].text,
    compatibilityDate: ServiceSimulator.COMPATIBILITY_DATE,
    host: '127.0.0.1',
    port: 0,
  });
  return { url: (await miniflare.ready).href, dispose: () => miniflare.dispose() };
};

/** The innermost message of an error chain: the client wraps what the provider said in a `CallError`. */
const messageOf = (error: unknown): string => {
  let current: unknown = error;
  while (current instanceof Error && current.cause instanceof Error) {
    current = current.cause;
  }
  return current instanceof Error ? current.message : String(current);
};

/** Calls `count` on one client, keeping a failure as an answer so every flavour reports. */
const count = (flavour: string, host: string, effect: Effect.Effect<Answer['result'], unknown>): Promise<Answer> =>
  EffectEx.runPromise(
    effect.pipe(
      Effect.map((result): Answer => ({ flavour, host, result })),
      Effect.catch((error) => Effect.succeed<Answer>({ flavour, host, error: messageOf(error) })),
    ),
  );

/**
 * Builds the TextStats service in all three flavours, hosts each as EDGE would and calls `count` on each through the
 * same typed client; then runs the `dxos` flavour in process, as a browser would.
 */
export const run = async (texts: readonly string[]): Promise<Answer[]> => {
  const external = await deployExternal();
  process.env.TEXT_STATS_URL = external.url;
  const answers: Answer[] = [];
  try {
    for (const [flavour, dir] of Object.entries(SERVICES)) {
      await using simulator = await ServiceSimulator.run(join(ROOT, dir), { version: '0.1.0', write: false });
      const client = simulator.client(TextStats);
      const host = simulator.manifest.runtime.kind === 'hosted' ? 'worker loader' : 'external url';
      for (const text of texts) {
        answers.push(await count(flavour, host, client.count({ text })));
      }
    }

    // In process: the provider is installed as any provider is, and the consumer yields the contract.
    const { default: provider } = await import('../services/text-stats-dxos/service.ts');
    const layer = ServiceLocal.layer(TextStats, provider);
    for (const text of texts) {
      answers.push(
        await count(
          'dxos',
          'in process',
          Effect.gen(function* () {
            const stats = yield* TextStats;
            return yield* stats.count({ text });
          }).pipe(Effect.provide(layer)),
        ),
      );
    }
  } finally {
    await external.dispose();
  }
  return answers;
};

/** Builds every sample without hosting it: the manifests EDGE's registry would store. */
export const manifests = async () =>
  Promise.all(
    Object.values(SERVICES).map(
      async (dir) => (await ServiceBuild.build(join(ROOT, dir), { version: '0.1.0', write: false })).manifest,
    ),
  );

if (import.meta.url === `file://${process.argv[1]}`) {
  const answers = await run(['The quick brown fox jumps over the lazy dog.', 'x'.repeat(10_001)]);
  console.table(
    answers.map(({ flavour, host, result, error }) => ({
      flavour,
      host,
      words: result?.words,
      characters: result?.characters,
      by: result?.by,
      error,
    })),
  );
}

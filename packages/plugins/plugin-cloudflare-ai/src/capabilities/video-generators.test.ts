//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { ServiceRuntime } from '@dxos/compute-runtime';
import * as Credential from '@dxos/compute/Credential';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Filter } from '@dxos/echo';
import { SpaceId } from '@dxos/keys';
import * as VideoGenerator from '@dxos/plugin-studio/VideoGenerator';

import { Catalog } from '../catalog/index.ts';
import { type Transport } from '../services/cloudflare-run.ts';
import { providers } from './video-generators.ts';

type Sent = { readonly path: string; readonly body: unknown };

/** Cloudflare's API as the providers call it: the account list, then a run that answers `run`. */
const stubCloudflare = (run: unknown) => {
  const sent: Sent[] = [];
  const transport: Transport = async (target, init) => {
    sent.push({ path: target.pathname, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    return new Response(JSON.stringify(target.pathname.endsWith('/accounts') ? { result: [{ id: 'acc-1' }] } : run));
  };
  return { sent, transport };
};

const credentials = Service.feature(Credential.CredentialsService, {
  queryCredentials: async () => [],
  getCredential: async ({ service }) => ({ service: service ?? '', apiKey: 'cf-token' }),
});

/** A broker over the catalog's providers, bound to a space as a process's broker is. */
const makeBroker = (transport: Transport) =>
  Effect.map(
    ServiceRuntime.make({ hostId: 'local', providers: providers({ transport }), features: [credentials] }),
    (runtime) => ServiceBroker.bind(runtime.broker, { space: SpaceId.random() }),
  );

describe('Catalog', () => {
  it('states a price and a model for every generator', () => {
    expect(Catalog.models.length).toBeGreaterThan(10);
    for (const model of Catalog.models) {
      const metadata = Catalog.metadata(model);
      expect(metadata.model).toEqual(model.id);
      expect(metadata.pricePerSecond).toBeGreaterThan(0);
    }
  });

  it('fits a duration to a range and prices the resolution tier', () => {
    const model: Catalog.Model = {
      id: 'test/ranged',
      name: 'Ranged',
      vendor: 'Test',
      description: '',
      prices: { 'default': 0.02, '1080p': 0.04 },
      duration: { min: 2, max: 10 },
      resolutions: ['720p', '1080P'],
    };
    expect(Catalog.fit(model, { prompt: 'a boat', duration: 30, resolution: '1080p' })).toEqual({
      input: { prompt: 'a boat', duration: 10, resolution: '1080P' },
      duration: 10,
      cost: 0.4,
    });
    expect(Catalog.fit(model, { prompt: 'a boat', duration: 1, resolution: '4k' })).toEqual({
      input: { prompt: 'a boat', duration: 2 },
      duration: 2,
      cost: 0.04,
    });
  });

  it('moves a duration to the shortest listed value that covers it, in the form the model lists', () => {
    const model: Catalog.Model = {
      id: 'test/listed',
      name: 'Listed',
      vendor: 'Test',
      description: '',
      prices: { default: 0.1 },
      duration: { values: ['4s', '6s', '8s'] },
      resolutions: [],
    };
    expect(Catalog.fit(model, { prompt: 'a boat', duration: 5 }).input.duration).toEqual('6s');
    expect(Catalog.fit(model, { prompt: 'a boat', duration: 20 })).toMatchObject({ duration: 8, cost: 0.8 });
    expect(Catalog.metadata(model).maxDuration).toEqual(8);
  });
});

describe('video generators', () => {
  it.effect('are found by price, and the chosen one runs its model on the connected account', () =>
    Effect.gen(function* () {
      // The shape P-Video answered with through AI Gateway on 2026-12-08.
      const { sent, transport } = stubCloudflare({
        result: { state: 'Completed', result: { video: 'https://example.com/clip.mp4' } },
      });
      const broker = yield* makeBroker(transport);

      const cheap = yield* ServiceBroker.query(
        VideoGenerator.Contract,
        Filter.props({ pricePerSecond: Filter.lte(0.02) }),
      ).pipe(Effect.provideService(ServiceBroker.ServiceBroker, broker));
      expect(cheap.length).toBeGreaterThan(0);
      expect(cheap.length).toBeLessThan(Catalog.models.length);
      expect(cheap.every(({ metadata }) => metadata.pricePerSecond <= 0.02)).toBe(true);

      const generator = cheap.find(({ id }) => id === 'pruna/p-video');
      expect(generator?.metadata.vendor).toEqual('Pruna AI');
      const client = yield* Effect.fromNullishOr(generator).pipe(Effect.flatten);
      const clip = yield* client.generate({ prompt: 'a paper boat', duration: 3 });

      expect(clip).toEqual({
        url: 'https://example.com/clip.mp4',
        contentType: 'video/mp4',
        model: 'pruna/p-video',
        duration: 3,
        cost: 0.06,
      });
      expect(sent).toEqual([
        { path: '/client/v4/accounts', body: undefined },
        {
          path: '/client/v4/accounts/acc-1/ai/run',
          body: { model: 'pruna/p-video', input: { prompt: 'a paper boat', duration: 3 } },
        },
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("fail a call with Cloudflare's own reason", () =>
    Effect.gen(function* () {
      const { transport } = stubCloudflare({
        success: false,
        errors: [{ message: 'Insufficient unified billing credits.', code: 2021 }],
        result: {},
      });
      const broker = yield* makeBroker(transport);
      const [generator] = yield* ServiceBroker.query(VideoGenerator.Contract).pipe(
        Effect.provideService(ServiceBroker.ServiceBroker, broker),
      );
      const client = yield* generator;
      const error = yield* client.generate({ prompt: 'a paper boat' }).pipe(Effect.flip);
      expect(error.message).toContain('Insufficient unified billing credits.');
    }).pipe(Effect.scoped),
  );
});

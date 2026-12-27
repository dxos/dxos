//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Service from './Service.ts';
import * as ServiceEndpoint from './ServiceEndpoint.ts';
import * as ServiceStub from './ServiceStub.ts';

const Clock = Service.make('org.dxos.service.test.clock', {
  version: '1.2.0',
  methods: {
    // A date is not JSON, so it shows that both halves use the schema's encoding.
    after: { payload: Schema.Struct({ date: Schema.Date, days: Schema.Finite }), success: Schema.Date },
    find: { payload: Schema.Struct({ name: Schema.String }), success: Schema.NullOr(Schema.String) },
    fail: { payload: Schema.Struct({}), success: Schema.Void },
    absent: { payload: Schema.Struct({}), success: Schema.Void },
    ticks: { payload: Schema.Struct({}), success: Schema.Finite, stream: true },
  },
  properties: {},
  events: {},
});

const DAY = 86_400_000;

const clock: Service.Client<(typeof Clock)['shape']> = {
  after: ({ date, days }) => Effect.succeed(new Date(date.getTime() + days * DAY)),
  find: ({ name }) => Effect.succeed(name === 'noon' ? '12:00' : null),
  fail: () => Effect.fail(new Service.CallError({ message: 'The clock stopped.' })),
  absent: () => Effect.fail(new Service.NotAvailableError()),
  ticks: () => Stream.make(1, 2),
};

const endpoint = ServiceEndpoint.serve(Clock, clock);
const send = (request: Request) => EffectEx.runPromise(endpoint(request));
const stub = ServiceStub.make(Clock, { url: 'https://clock.test/', fetch: send });

const post = async (member: string, body: string, headers: Record<string, string> = {}) => {
  const url = `https://clock.test${ServiceEndpoint.path(Clock.key, member)}`;
  const response = await send(new Request(url, { method: 'POST', body, headers }));
  const answer: unknown = await response.json();
  return { status: response.status, body: answer };
};

const failureOf = async (effect: Effect.Effect<unknown, Service.Failure>) => {
  const exit = await Effect.runPromiseExit(effect);
  return Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined;
};

describe('a contract over HTTP', () => {
  test('values cross in the encoding of their schemas', async ({ expect }) => {
    const date = new Date('2026-12-25T00:00:00.000Z');
    expect(await EffectEx.runPromise(stub.after({ date, days: 1 }))).toEqual(new Date('2026-12-26T00:00:00.000Z'));
    expect(await EffectEx.runPromise(stub.find({ name: 'noon' }))).toBe('12:00');
    expect(await EffectEx.runPromise(stub.find({ name: 'dusk' }))).toBeNull();
  });

  test('a caller needs no stub', async ({ expect }) => {
    expect(await post('find', '{"name":"noon"}')).toEqual({ status: 200, body: '12:00' });
  });

  test('a payload of another shape is refused before the method runs', async ({ expect }) => {
    for (const body of ['{"name":1}', 'not json', '']) {
      const { status, body: answer } = await post('find', body);
      expect(status).toBe(400);
      expect(answer).toMatchObject({ error: { code: 'invalid-request', retryable: false, member: 'find' } });
    }
  });

  test('a member that is not a served method is not found', async ({ expect }) => {
    for (const member of ['ticks', 'missing', 'toString']) {
      expect(await post(member, '{}')).toMatchObject({ status: 404, body: { error: { code: 'member-not-found' } } });
    }
    const other = await send(new Request('https://clock.test/service/org.dxos.other/find', { method: 'POST' }));
    expect(other.status).toBe(404);
    const get = await send(new Request(`https://clock.test${ServiceEndpoint.path(Clock.key, 'find')}`));
    expect(get.status).toBe(404);
  });

  test('a caller built against another major version is refused', async ({ expect }) => {
    const call = (version: string) => post('find', '{"name":"noon"}', { [ServiceEndpoint.VERSION_HEADER]: version });
    expect((await call('1.1.0')).status).toBe(200);
    expect((await call('1.3.0')).status).toBe(409);
    expect((await call('2.0.0')).body).toMatchObject({ error: { code: 'version-mismatch' } });
  });

  test('a failure reaches the caller as a call error with its code', async ({ expect }) => {
    const failed = await failureOf(stub.fail({}));
    expect(failed).toBeInstanceOf(Service.CallError);
    expect(failed).toMatchObject({
      cause: { message: expect.stringContaining('The clock stopped.'), context: { code: 'failed', status: 500 } },
    });
    expect(await failureOf(stub.absent({}))).toMatchObject({
      cause: { context: { code: 'unavailable', status: 503 } },
    });
  });

  test('a server that answers with something else is a call error', async ({ expect }) => {
    const broken = ServiceStub.make(Clock, {
      url: 'https://clock.test',
      fetch: async () => new Response('<html>', { status: 502 }),
    });
    expect(await failureOf(broken.find({ name: 'noon' }))).toMatchObject({
      cause: { message: expect.stringContaining('The service answered 502.'), context: { status: 502 } },
    });
  });
});

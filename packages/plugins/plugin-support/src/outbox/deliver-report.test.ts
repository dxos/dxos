//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { Config } from '@dxos/config';
import * as EffectEx from '@dxos/effect/EffectEx';
import type * as Observability from '@dxos/observability/Observability';

import { deliverReport } from './deliver-report.ts';
import type * as OutboxStore from './OutboxStore.ts';

const config = new Config({ runtime: { app: { env: { DX_DISCORD_SERVICE_URL: 'https://edge.test/discord' } } } });

const entry: OutboxStore.Entry = {
  id: 'a',
  createdAt: 0,
  attempts: 1,
  payload: {
    title: 'Broken',
    body: 'It broke.',
    labels: ['Composer Feedback Form'],
    includeLogs: true,
    did: 'did:dx:me',
    session: { distinctId: 'me', widgetSessionId: 'then' },
  },
  screenshot: { bytes: new Uint8Array([1]), type: 'image/jpeg' },
};

const setup = ({ imageStatus = 200 }: { imageStatus?: number } = {}) => {
  const issues: any[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL | string, init: RequestInit) => {
      if (String(url).startsWith('https://image.test')) {
        return new Response(JSON.stringify({ url: 'https://img.test/1' }), { status: imageStatus });
      }
      issues.push({ url: String(url), ...JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ reportId: 'r', issueId: 'i', issueIdentifier: 'DX-1', issueUrl: 'u' }));
    }),
  );
  const uploadLogs = vi.fn(async () => 'logs/1');
  const saved: object[] = [];
  const observability = {
    support: {
      uploadLogs,
      sessionContext: () => ({ distinctId: 'me', widgetSessionId: 'now' }),
      flushLogs: async () => {},
    },
  } as unknown as Observability.Observability;
  const deliver = (overrides: Partial<OutboxStore.Entry> = {}) =>
    EffectEx.runPromise(
      Effect.result(
        deliverReport(
          { ...entry, ...overrides },
          {
            config,
            observability,
            imageServiceUrl: 'https://image.test',
            save: (uploads) => Effect.sync(() => void saved.push(uploads)),
          },
        ),
      ),
    );
  return { deliver, issues, saved, uploadLogs };
};

describe('deliverReport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('uploads the screenshot and logs, then files the issue under the session it was written in', async () => {
    const { deliver, issues, saved } = setup();
    expect((await deliver())._tag).toBe('Success');
    expect(saved).toEqual([{ screenshotUrl: 'https://img.test/1' }, { logKey: 'logs/1' }]);
    expect(issues).toEqual([
      {
        url: 'https://edge.test/discord/issue',
        title: 'Broken',
        body: 'It broke.\n\nReported at 1970-01-01T00:00:00.000Z.',
        labels: ['Composer Feedback Form'],
        did: 'did:dx:me',
        screenshotUrl: 'https://img.test/1',
        logKey: 'logs/1',
        posthog: { distinctId: 'me', widgetSessionId: 'then' },
      },
    ]);
  });

  test('does not repeat finished uploads', async () => {
    const { deliver, issues, saved, uploadLogs } = setup();
    await deliver({ screenshot: undefined, screenshotUrl: 'https://img.test/0', logKey: 'logs/0' });
    expect(uploadLogs).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
    expect(issues[0]).toMatchObject({ screenshotUrl: 'https://img.test/0', logKey: 'logs/0' });
  });

  test('retries a failed screenshot, then files without it and says so', async () => {
    const { deliver, issues } = setup({ imageStatus: 500 });
    expect((await deliver())._tag).toBe('Failure');
    expect(issues).toHaveLength(0);
    expect((await deliver({ attempts: 3 }))._tag).toBe('Success');
    expect(issues[0].screenshotUrl).toBeUndefined();
    expect(issues[0].body).toContain('The screenshot could not be uploaded.');
  });
});

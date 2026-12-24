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

/** The outbox's limit on one delivery. */
const DELIVERY_TIMEOUT_MS = 5 * 60 * 1000;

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
    displayName: 'Ada',
    session: { distinctId: 'me', widgetSessionId: 'then' },
  },
  screenshot: { bytes: new Uint8Array([1]), type: 'image/jpeg' },
};

type SetupOptions = {
  files?: boolean;
  hang?: boolean;
  exportLogs?: () => Promise<Blob | undefined>;
};

/** `files` is whether the service takes uploads; with `hang` it never answers them. */
const setup = ({
  files = true,
  hang = false,
  exportLogs = async () => new Blob(['{}'], { type: 'application/gzip' }),
}: SetupOptions = {}) => {
  const issues: any[] = [];
  const uploaded: { name: string | null; type: string; bytes: number }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL | string, init: RequestInit) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname === '/discord/issue/files') {
        if (hang) {
          return new Promise<Response>(() => {});
        }
        const name = searchParams.get('name');
        if (!files || !(init.body instanceof Blob)) {
          return new Response('', { status: 404 });
        }
        uploaded.push({ name, type: init.body.type, bytes: init.body.size });
        return Response.json({ url: `https://uploads.test/${name}` });
      }
      issues.push({ url: String(url), ...JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ reportId: 'r', issueId: 'i', issueIdentifier: 'DX-1', issueUrl: 'u' }));
    }),
  );
  const saved: object[] = [];
  const observability = {
    support: {
      exportLogs,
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
            save: (uploads) => Effect.sync(() => void saved.push(uploads)),
          },
        ),
      ),
    );
  return { deliver, issues, saved, uploaded };
};

describe('deliverReport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('puts the screenshot and logs in the issue tracker for the issue to attach', async () => {
    const { deliver, issues, saved, uploaded } = setup();
    expect((await deliver())._tag).toBe('Success');
    expect(uploaded).toEqual([
      { name: 'screenshot.jpg', type: 'image/jpeg', bytes: 1 },
      { name: 'composer-logs.ndjson.gz', type: 'application/gzip', bytes: 2 },
    ]);
    const screenshotUrl = 'https://uploads.test/screenshot.jpg';
    const logUrl = 'https://uploads.test/composer-logs.ndjson.gz';
    expect(saved).toEqual([{ screenshotUrl }, { logUrl }]);
    expect(issues).toEqual([
      {
        url: 'https://edge.test/discord/issue',
        title: 'Broken',
        body: 'It broke.\n\nReported at 1970-01-01T00:00:00.000Z.',
        labels: ['Composer Feedback Form'],
        did: 'did:dx:me',
        displayName: 'Ada',
        screenshotUrl,
        logUrl,
        posthog: { distinctId: 'me', widgetSessionId: 'then' },
      },
    ]);
  });

  test('does not repeat finished uploads', async () => {
    const { deliver, issues, saved, uploaded } = setup();
    await deliver({ screenshotUrl: 'https://uploads.test/0', logUrl: 'https://uploads.test/1' });
    expect(uploaded).toEqual([]);
    expect(saved).toEqual([]);
    expect(issues[0]).toMatchObject({ screenshotUrl: 'https://uploads.test/0', logUrl: 'https://uploads.test/1' });
  });

  test('files without logs that cannot be read, and says so', async () => {
    const { deliver, issues } = setup({ exportLogs: () => Promise.reject(new Error('storage is blocked')) });
    expect((await deliver())._tag).toBe('Success');
    expect(issues[0].body).toContain('There were no debug logs to attach.');
  });

  test('retries failed uploads, then files without them and says so', async () => {
    const { deliver, issues } = setup({ files: false });
    expect((await deliver())._tag).toBe('Failure');
    expect(issues).toHaveLength(0);
    expect((await deliver({ attempts: 3 }))._tag).toBe('Success');
    expect(issues[0].screenshotUrl).toBeUndefined();
    expect(issues[0].body).toContain('Could not be uploaded: screenshot, debug logs.');
  });

  test('gives up on uploads that hang before the delivery itself times out', async () => {
    vi.useFakeTimers();
    const { deliver, issues } = setup({ hang: true });
    const delivered = deliver({ attempts: 3 });
    await vi.advanceTimersByTimeAsync(DELIVERY_TIMEOUT_MS - 1);
    expect(issues).toHaveLength(1);
    expect(issues[0].body).toContain('Could not be uploaded: screenshot, debug logs.');
    expect((await delivered)._tag).toBe('Success');
  });
});

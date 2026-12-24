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

type SetupOptions = {
  files?: boolean;
  imageStatus?: number;
  exportLogs?: () => Promise<Blob | undefined>;
  uploadLogs?: () => Promise<string | undefined>;
};

/** `files` is the issue tracker's own upload route, which older services do not have. */
const setup = ({
  files = true,
  imageStatus = 200,
  exportLogs = async () => new Blob(['{}'], { type: 'application/gzip' }),
  uploadLogs = vi.fn(async (): Promise<string | undefined> => 'logs/1'),
}: SetupOptions = {}) => {
  const issues: any[] = [];
  const uploaded: { name: string | null; type: string; bytes: number }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL | string, init: RequestInit) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname === '/discord/issue/files') {
        const name = searchParams.get('name');
        if (!files || !(init.body instanceof Blob)) {
          return new Response('', { status: 404 });
        }
        uploaded.push({ name, type: init.body.type, bytes: init.body.size });
        return Response.json({ url: `https://uploads.test/${name}` });
      }
      if (String(url).startsWith('https://image.test')) {
        return new Response(JSON.stringify({ url: 'https://img.test/1' }), { status: imageStatus });
      }
      issues.push({ url: String(url), ...JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ reportId: 'r', issueId: 'i', issueIdentifier: 'DX-1', issueUrl: 'u' }));
    }),
  );
  const saved: object[] = [];
  const observability = {
    support: {
      uploadLogs,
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
            imageServiceUrl: 'https://image.test',
            save: (uploads) => Effect.sync(() => void saved.push(uploads)),
          },
        ),
      ),
    );
  return { deliver, issues, saved, uploaded, uploadLogs };
};

describe('deliverReport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('puts the screenshot and logs in the issue tracker for the issue to attach', async () => {
    const { deliver, issues, saved, uploaded, uploadLogs } = setup();
    expect((await deliver())._tag).toBe('Success');
    expect(uploaded).toEqual([
      { name: 'screenshot.jpg', type: 'image/jpeg', bytes: 1 },
      { name: 'composer-logs.ndjson.gz', type: 'application/gzip', bytes: 2 },
    ]);
    const screenshotUrl = 'https://uploads.test/screenshot.jpg';
    const logUrl = 'https://uploads.test/composer-logs.ndjson.gz';
    expect(saved).toEqual([{ screenshotUrl }, { logUrl }]);
    expect(issues[0]).toMatchObject({ screenshotUrl, logUrl });
    expect(uploadLogs).not.toHaveBeenCalled();
  });

  test('falls back to the image and log stores, and files under the session it was written in', async () => {
    const { deliver, issues, saved } = setup({ files: false });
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

  test('does not upload logs again that the issue tracker already has', async () => {
    const { deliver, issues, uploaded } = setup();
    await deliver({ screenshot: undefined, logUrl: 'https://uploads.test/0' });
    expect(uploaded).toEqual([]);
    expect(issues[0]).toMatchObject({ logUrl: 'https://uploads.test/0' });
  });

  test('files without logs that cannot be read, and says so', async () => {
    const { deliver, issues } = setup({
      exportLogs: () => Promise.reject(new Error('storage is blocked')),
      uploadLogs: async () => undefined,
    });
    expect((await deliver())._tag).toBe('Success');
    expect(issues[0].body).toContain('The debug logs could not be uploaded.');
  });

  test('retries a failed screenshot, then files without it and says so', async () => {
    const { deliver, issues } = setup({ files: false, imageStatus: 500 });
    expect((await deliver())._tag).toBe('Failure');
    expect(issues).toHaveLength(0);
    expect((await deliver({ attempts: 3 }))._tag).toBe('Success');
    expect(issues[0].screenshotUrl).toBeUndefined();
    expect(issues[0].body).toContain('The screenshot could not be uploaded.');
  });
});

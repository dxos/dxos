//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { describe, expect, test } from 'vitest';

import { type Autocue } from '@dxos/qa';

import { BundleError, bundleRoot, loadBundle, manifestOf, rebaseManifest } from './bundle.ts';

const manifest: Autocue.Manifest = {
  format: 'autocue@1',
  title: 'Chess',
  archive: 'bundle.zip',
  demos: [
    {
      id: 'opening',
      title: 'Play the opening',
      poster: 'opening/poster.jpg',
      videos: [
        { src: 'opening/demo.mp4', type: 'video/mp4' },
        { src: 'https://cdn.example.com/demo.webm', type: 'video/webm' },
      ],
      chapters: [],
      recording: {},
    },
  ],
};

describe('bundleRoot', () => {
  test('a folder, its page, and its manifest share one root', () => {
    const root = 'https://dx.pub/demo/2026-10-29-chess/';
    expect(bundleRoot('https://dx.pub/demo/2026-10-29-chess').href).toBe(root);
    expect(bundleRoot(root).href).toBe(root);
    expect(bundleRoot(`${root}index.html#opening`).href).toBe(root);
    expect(bundleRoot(`${root}autocue.json?v=2`).href).toBe(root);
    expect(bundleRoot('https://dx.pub/demo/chess.v2').href).toBe('https://dx.pub/demo/chess.v2/');
  });
});

describe('manifestOf', () => {
  test('a folder or page reads autocue.json; a JSON URL is read as given', () => {
    expect(manifestOf('https://dx.pub/demo/chess/')).toBe('https://dx.pub/demo/chess/autocue.json');
    expect(manifestOf('https://dx.pub/demo/chess/index.html')).toBe('https://dx.pub/demo/chess/autocue.json');
    expect(manifestOf('http://localhost/assets/autocue.CFtW7ibn.json')).toBe(
      'http://localhost/assets/autocue.CFtW7ibn.json',
    );
  });
});

describe('rebaseManifest', () => {
  test('bundle paths become absolute and absolute URLs are kept', () => {
    const rebased = rebaseManifest(manifest, 'https://dx.pub/demo/chess/');
    expect(rebased.hosted).toBe('https://dx.pub/demo/chess/');
    expect(rebased.archive).toBe('https://dx.pub/demo/chess/bundle.zip');
    expect(rebased.demos[0].poster).toBe('https://dx.pub/demo/chess/opening/poster.jpg');
    expect(rebased.demos[0].videos.map((video) => video.src)).toEqual([
      'https://dx.pub/demo/chess/opening/demo.mp4',
      'https://cdn.example.com/demo.webm',
    ]);
  });

  test('a hosted address the manifest names wins', () => {
    const rebased = rebaseManifest({ ...manifest, hosted: 'https://dx.pub/demo/chess/' }, 'http://localhost/chess/');
    expect(rebased.hosted).toBe('https://dx.pub/demo/chess/');
  });

  test('only http and https URLs are kept', () => {
    expect(() => rebaseManifest({ ...manifest, archive: 'javascript:alert(1)' }, 'https://dx.pub/demo/chess/')).toThrow(
      'unsupported URL scheme',
    );
    expect(() => rebaseManifest({ ...manifest, hosted: 'data:text/html,x' }, 'https://dx.pub/demo/chess/')).toThrow(
      'unsupported URL scheme',
    );
  });
});

describe('loadBundle', () => {
  const load = (url: string, body: unknown) => {
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify(body));
    return Effect.runPromiseExit(Effect.flip(loadBundle(url)))
      .then((exit) => (Exit.isSuccess(exit) ? exit.value : Promise.reject(exit.cause)))
      .finally(() => {
        globalThis.fetch = fetch;
      });
  };

  test('a malformed URL fails with a BundleError', async () => {
    expect(await load('not a url', manifest)).toBeInstanceOf(BundleError);
  });

  test('a demo without videos fails with a BundleError', async () => {
    const error = await load('https://dx.pub/demo/chess/', { ...manifest, demos: [{ id: 'x', title: 'X' }] });
    expect(error.reason).toBe('not an autocue@1 manifest');
  });

  test('a demo without a recording fails with a BundleError', async () => {
    const { recording: _, ...demo } = manifest.demos[0];
    const error = await load('https://dx.pub/demo/chess/', { ...manifest, demos: [demo] });
    expect(error.reason).toBe('not an autocue@1 manifest');
  });

  test('a measured flow needs no video', async () => {
    const result = { path: ['a'], kind: 'perf', status: 'passed', durationMs: 1, score: 1, metrics: {} };
    const demo = { ...manifest.demos[0], videos: [], perfcue: { result } };
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ ...manifest, demos: [demo] }));
    const loaded = await Effect.runPromiseExit(loadBundle('https://dx.pub/demo/chess/')).finally(() => {
      globalThis.fetch = fetch;
    });
    expect(Exit.isSuccess(loaded) && loaded.value.demos[0].videos).toEqual([]);
  });

  test('a demo with neither video nor metrics fails with a BundleError', async () => {
    const demo = { ...manifest.demos[0], videos: [] };
    const error = await load('https://dx.pub/demo/chess/', { ...manifest, demos: [demo] });
    expect(error.reason).toBe('not an autocue@1 manifest');
  });

  test('a malformed recording fails with a BundleError', async () => {
    const demo = { ...manifest.demos[0], recording: { git: { commit: 42 } } };
    const error = await load('https://dx.pub/demo/chess/', { ...manifest, demos: [demo] });
    expect(error.reason).toBe('not an autocue@1 manifest');
  });

  test('an unsafe link fails with a BundleError', async () => {
    const error = await load('https://dx.pub/demo/chess/', { ...manifest, archive: 'javascript:alert(1)' });
    expect(error.reason).toBe('unsupported URL scheme: javascript:');
  });
});

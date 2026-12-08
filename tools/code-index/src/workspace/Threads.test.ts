//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';

import * as Threads from './Threads.ts';

describe('Threads', () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'code-index-threads-'));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const anchor: Threads.Anchor = {
    path: 'packages/lib/src/Box.ts',
    line: 12,
    text: '  add(object: Obj): void {',
    symbol: 'https://dxos.org/deus/file/packages/lib/src/Box.ts#Box.add',
    offset: 0,
  };

  test('a thread is started, replied to and resolved in a markdown file of the repository', async ({ expect }) => {
    const threads = Threads.make(root);
    const { started, replied, resolved, listed } = await EffectEx.runPromise(
      Effect.gen(function* () {
        const started = yield* threads.start(anchor, { author: 'user', text: 'Take a target as well.' });
        const replied = yield* threads.reply(started.id, { author: 'claude', text: 'Done in the next change.' });
        const resolved = yield* threads.setStatus(started.id, 'resolved');
        const listed = yield* threads.list();
        return { started, replied, resolved, listed };
      }),
    );
    expect(started.id).toBe('T-1');
    expect(replied?.messages.map((message) => message.author)).toEqual(['user', 'claude']);
    expect(resolved?.status).toBe('resolved');
    expect(listed).toEqual([resolved]);

    const file = await readFile(join(Threads.dirOf(root), 'T-1.md'), 'utf8');
    expect(file).toContain('status: resolved');
    // The line's leading spaces survive the round trip.
    expect(file).toContain('text: "  add(object: Obj): void {"');
    expect(Threads.parse(file)).toEqual(resolved);
  });

  test('a reply to a thread that does not exist changes nothing', async ({ expect }) => {
    const reply = await EffectEx.runPromise(Threads.make(root).reply('T-99', { author: 'user', text: 'Hello?' }));
    expect(reply).toBeUndefined();
  });

  describe('locate', () => {
    const lines = ['class Box {', '  width = 1;', '  add(object: Obj): void {', '  }', '}'];

    test('the line follows its declaration when lines above it are added', ({ expect }) => {
      // The declaration now starts at line 3, so offset 0 is line 3; its text confirms it.
      expect(Threads.locate({ ...anchor, line: 12 }, lines, 3)).toBe(3);
    });

    test('without the declaration, the nearest line that still reads the same is taken', ({ expect }) => {
      const { symbol: _symbol, offset: _offset, ...bare } = anchor;
      expect(Threads.locate({ ...bare, line: 1 }, lines)).toBe(3);
    });

    test('a line edited away is placed where it was expected', ({ expect }) => {
      expect(Threads.locate({ ...anchor, text: 'gone();' }, lines, 2)).toBe(2);
    });
  });
});

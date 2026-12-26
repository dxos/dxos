//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { Database, Obj, Ref } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Doc } from '@dxos/echo-doc';
import { Text } from '@dxos/schema';
import { Outline, Person, Task } from '@dxos/types';

import updateOutlineItem from './update-outline-item.ts';
import updateOutline from './update-outline.ts';

const TestLayer = TestDatabaseLayer({ types: [Outline.Outline, Person.Person, Task.Task, Text.Text] });

const REQUEST = '@Kai find the pricing task';

describe('update-outline-item', () => {
  it.effect('makes an item a reference to an object, in place', () =>
    Effect.gen(function* () {
      const { outline, item } = yield* seed(`- Plan\n  - [ ] ${REQUEST}\n  - [ ] Next`);
      const task = yield* Database.add(Task.make({ title: 'Pricing [v2]' }));

      const { content } = yield* updateOutlineItem.handler({ outline, item, object: Ref.make(task) });
      expect(content).toBe(`- Plan\n  - [Pricing \\[v2\\]](${Obj.getURI(task)})\n  - [ ] Next`);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('leaves the checkbox of an empty item above', () =>
    Effect.gen(function* () {
      const { outline, item } = yield* seed(`- [ ] \n- [ ] ${REQUEST}`);
      const task = yield* Database.add(Task.make({ title: 'Pricing' }));

      const { content } = yield* updateOutlineItem.handler({ outline, item, object: Ref.make(task) });
      expect(content).toBe(`- [ ] \n- [Pricing](${Obj.getURI(task)})`);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('refuses an item that was split in two', () =>
    Effect.gen(function* () {
      const { outline, text, item } = yield* seed(`- ${REQUEST}`);
      yield* updateOutline.handler({ outline, content: '- @Kai find\n- the pricing task' });

      const exit = yield* Effect.exit(updateOutlineItem.handler({ outline, item, text: 'x' }));
      expect(String(exit)).toContain('InvalidOperationInput');
      expect(text.content).toBe('- @Kai find\n- the pricing task');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('finds the item after the outline changed around it', () =>
    Effect.gen(function* () {
      const { outline, text, item } = yield* seed(`- One\n- [ ] ${REQUEST}\n- Three`);
      // As an agent does that adds items before it answers.
      yield* updateOutline.handler({ outline, content: `- Zero\n${text.content}\n- Four` });

      const { content } = yield* updateOutlineItem.handler({ outline, item, text: 'Pricing\nis due Friday' });
      expect(content).toBe('- Zero\n- One\n- [ ] Pricing is due Friday\n- Three\n- Four');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('nests items below the one it retitles, after those already there', () =>
    Effect.gen(function* () {
      const { outline, item } = yield* seed(`- Plan\n  - [ ] ${REQUEST}\n    - Mine\n  - [ ] Next`);

      const { content } = yield* updateOutlineItem.handler({
        outline,
        item,
        text: 'Pricing',
        children: '\n  - [ ] Draft\n    - Ask Lee\n\n  Publish\n',
      });
      expect(content).toBe(
        '- Plan\n  - [ ] Pricing\n    - Mine\n    - [ ] Draft\n      - Ask Lee\n    - Publish\n  - [ ] Next',
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('nests items below the last item', () =>
    Effect.gen(function* () {
      const { outline, item } = yield* seed(`- ${REQUEST}`);
      const { content } = yield* updateOutlineItem.handler({
        outline,
        item,
        text: 'Pricing',
        children: '- One\n- Two',
      });
      expect(content).toBe('- Pricing\n  - One\n  - Two');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('leaves what the author writes after the item', () =>
    Effect.gen(function* () {
      const { outline, text, item } = yield* seed(`- One\n- ${REQUEST}`);
      yield* updateOutline.handler({ outline, content: `${text.content} please\n- Next` });

      const { content } = yield* updateOutlineItem.handler({ outline, item, text: 'Pricing' });
      expect(content).toBe('- One\n- Pricing\n- Next');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('refuses an item that is gone, a made-up one, and both or neither replacement', () =>
    Effect.gen(function* () {
      const { outline, text, item } = yield* seed(`- One\n- ${REQUEST}\n- Three`);
      for (const input of [
        { item },
        { item, text: 'x', object: outline },
        { item: 'item-2', text: 'x' },
        { item: 'a:b', text: 'x' },
        { item: 'end:end', text: 'x' },
      ]) {
        const exit = yield* Effect.exit(updateOutlineItem.handler({ outline, ...input }));
        expect(String(exit)).toContain('InvalidOperationInput');
      }

      yield* updateOutline.handler({ outline, content: '- One\n- Three' });
      const exit = yield* Effect.exit(updateOutlineItem.handler({ outline, item, text: 'x' }));
      expect(String(exit)).toContain('InvalidOperationInput');
      expect(text.content).toBe('- One\n- Three');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('finds an item of one character, and refuses it once it is gone', () =>
    Effect.gen(function* () {
      const { outline, text, item } = yield* seed('- One\n- ?\n- Three', '?');
      yield* updateOutline.handler({ outline, content: `- Zero\n${text.content}` });
      const { content } = yield* updateOutlineItem.handler({ outline, item, text: 'Pricing' });
      expect(content).toBe('- Zero\n- One\n- Pricing\n- Three');

      const exit = yield* Effect.exit(updateOutlineItem.handler({ outline, item, text: 'x' }));
      expect(String(exit)).toContain('InvalidOperationInput');
      expect(text.content).toBe(content);
    }).pipe(Effect.provide(TestLayer)),
  );
});

/** An outline holding `request`, and the request's name. */
const seed = (content: string, request = REQUEST) =>
  Effect.gen(function* () {
    const outline = yield* Database.add(Outline.make({ name: 'Launch plan', content }));
    yield* Database.flush();
    const text = yield* Database.load(outline.content);
    const from = content.indexOf(request);
    const item = toCursorRange(Doc.createAccessor(text, ['content']), from, from + request.length - 1);
    return { outline: Ref.make(outline), text, item };
  });

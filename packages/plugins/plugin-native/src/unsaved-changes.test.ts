//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { leaveAnyway } from './unsaved-changes.ts';

describe('leaveAnyway', () => {
  const setup = (save: () => Promise<boolean>, has = true) => {
    const events: string[] = [];
    const guards = [
      {
        has: () => has,
        save: async () => {
          events.push('saving');
          const saved = await save();
          events.push('save ended');
          return saved;
        },
      },
    ];
    const leave = async () => {
      events.push('left');
    };
    return { events, guards, leave };
  };

  test('saves the changes made since the prompt before it leaves', async ({ expect }) => {
    const { events, guards, leave } = setup(async () => true);
    await leaveAnyway(guards, leave);
    expect(events).toEqual(['saving', 'save ended', 'left']);
  });

  test('leaves without waiting when nothing is unsaved', async ({ expect }) => {
    const { events, guards, leave } = setup(async () => true, false);
    await leaveAnyway(guards, leave);
    expect(events).toEqual(['left']);
  });

  test('leaves when the save does not end in time', async ({ expect }) => {
    const { events, guards, leave } = setup(() => new Promise(() => {}));
    await leaveAnyway(guards, leave, 10);
    expect(events).toEqual(['saving', 'left']);
  });

  test('leaves when the save fails', async ({ expect }) => {
    const { events, guards, leave } = setup(() => Promise.reject(new Error('save failed')));
    await leaveAnyway(guards, leave);
    expect(events).toEqual(['saving', 'left']);
  });
});

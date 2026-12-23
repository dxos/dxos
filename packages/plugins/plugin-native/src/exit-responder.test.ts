//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import type * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';

import { type ExitCommand, createExitResponder } from './exit-responder.ts';

/** A page with unsaved changes, whose saves end when the test says so. */
const setup = () => {
  const answers: ExitCommand[] = [];
  const toasts: LayoutOperation.Toast[] = [];
  const saves: PromiseWithResolvers<boolean>[] = [];
  const respond = createExitResponder({
    guards: () => [
      {
        has: () => true,
        save: () => {
          const save = Promise.withResolvers<boolean>();
          saves.push(save);
          return save.promise;
        },
      },
    ],
    answer: async (command) => {
      answers.push(command);
    },
    showToast: async (toast) => {
      toasts.push(toast);
    },
  });

  /** Raises a request and waits until the page is saving for it. */
  const request = async () => {
    const count = saves.length;
    const done = respond();
    while (saves.length === count) {
      await Promise.resolve();
    }
    return { done, save: saves[count] };
  };

  return { answers, toasts, request };
};

describe('createExitResponder', () => {
  test('quits once the changes are saved', async ({ expect }) => {
    const { answers, toasts, request } = setup();
    const { done, save } = await request();
    save.resolve(true);
    await done;
    expect(answers).toEqual(['defer_exit', 'confirm_exit']);
    expect(toasts).toHaveLength(0);
  });

  test('offers to quit anyway when the changes cannot be saved', async ({ expect }) => {
    const { answers, toasts, request } = setup();
    const { done, save } = await request();
    save.resolve(false);
    await done;
    expect(answers).toEqual(['defer_exit', 'cancel_exit']);

    toasts[0].onAction?.();
    expect(answers).toEqual(['defer_exit', 'cancel_exit', 'confirm_exit']);
  });

  test('a prompt left from an earlier request does not answer the one being saved for', async ({ expect }) => {
    const { answers, toasts, request } = setup();
    const first = await request();
    first.save.resolve(false);
    await first.done;

    const second = await request();
    answers.length = 0;
    toasts[0].onAction?.();
    expect(answers).toEqual([]);

    second.save.resolve(false);
    await second.done;
    expect(answers).toEqual(['cancel_exit']);
    toasts[1].onAction?.();
    expect(answers).toEqual(['cancel_exit', 'confirm_exit']);
  });

  test('a prompt works again when a later request fails without raising its own', async ({ expect }) => {
    const { answers, toasts, request } = setup();
    const first = await request();
    first.save.resolve(false);
    await first.done;

    const second = await request();
    second.save.reject(new Error('save failed'));
    await second.done;
    answers.length = 0;
    toasts[0].onAction?.();
    expect(answers).toEqual(['confirm_exit']);
  });
});

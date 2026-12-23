//
// Copyright 2026 DXOS.org
//

import { describe, test, vi } from 'vitest';

import type * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';

import { type ExitCommand, createExitResponder } from './exit-responder.ts';

/** Lets everything already resolved run, timers of the Effect scheduler included. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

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

  /** Runs `start` and waits for the save it begins. */
  const nextSave = async <T>(start: () => T) => {
    const count = saves.length;
    const done = start();
    await vi.waitFor(() => {
      if (saves.length === count) {
        throw new Error('no save started');
      }
    });
    return { done, save: saves[count] };
  };

  /** Raises a request and waits until the page is saving for it. */
  const request = () => nextSave(respond);
  /** Clicks the action of a prompt and waits until the page is saving for it. */
  const click = (toast: LayoutOperation.Toast) => nextSave(() => toast.onAction?.());

  return { answers, toasts, request, click };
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

  test('offers to quit anyway, which first tries to save what is pending by then', async ({ expect }) => {
    const { answers, toasts, request, click } = setup();
    const { done, save } = await request();
    save.resolve(false);
    await done;
    expect(answers).toEqual(['defer_exit', 'cancel_exit']);

    const forced = await click(toasts[0]);
    expect(answers).toEqual(['defer_exit', 'cancel_exit']);
    forced.save.resolve(false);
    await vi.waitFor(() => expect(answers).toEqual(['defer_exit', 'cancel_exit', 'confirm_exit']));
  });

  test('a prompt left from an earlier request does not answer the one being saved for', async ({ expect }) => {
    const { answers, toasts, request, click } = setup();
    const first = await request();
    first.save.resolve(false);
    await first.done;

    const second = await request();
    answers.length = 0;
    toasts[0].onAction?.();
    await settle();
    expect(answers).toEqual([]);

    second.save.resolve(false);
    await second.done;
    expect(answers).toEqual(['cancel_exit']);
    const forced = await click(toasts[1]);
    forced.save.resolve(true);
    await vi.waitFor(() => expect(answers).toEqual(['cancel_exit', 'confirm_exit']));
  });

  test('a request raised while quit anyway is saving gets its own answer', async ({ expect }) => {
    const { answers, toasts, request, click } = setup();
    const first = await request();
    first.save.resolve(false);
    await first.done;

    const forced = await click(toasts[0]);
    const second = await request();
    answers.length = 0;
    forced.save.resolve(true);
    await settle();
    expect(answers).toEqual([]);

    second.save.resolve(true);
    await second.done;
    expect(answers).toEqual(['confirm_exit']);
  });

  test('a prompt works again when a later request fails without raising its own', async ({ expect }) => {
    const { answers, toasts, request, click } = setup();
    const first = await request();
    first.save.resolve(false);
    await first.done;

    const second = await request();
    second.save.reject(new Error('save failed'));
    await second.done;
    answers.length = 0;
    const forced = await click(toasts[0]);
    forced.save.resolve(true);
    await vi.waitFor(() => expect(answers).toEqual(['confirm_exit']));
  });
});

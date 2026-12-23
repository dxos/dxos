//
// Copyright 2026 DXOS.org
//

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import type * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { log } from '@dxos/log';

import { leaveAnyway, saveBeforeLeaving, unsavedChangesToast } from './unsaved-changes.ts';

export type ExitCommand = 'defer_exit' | 'confirm_exit' | 'cancel_exit';

export type ExitResponderOptions = {
  guards: () => readonly AppCapabilities.UnsavedChanges[];
  /** Sends an answer to the shell, which applies it to the request it holds at that moment. */
  answer: (command: ExitCommand) => Promise<unknown>;
  showToast: (toast: LayoutOperation.Toast) => Promise<unknown>;
};

/**
 * Creates the handler for the shell's exit requests: it saves the changes that exist only in this page, then
 * confirms the exit; if they cannot be saved, it cancels the exit and a toast offers to quit anyway.
 */
export const createExitResponder = ({ guards, answer, showToast }: ExitResponderOptions) => {
  let answering = 0;
  // A prompt left from an earlier request says nothing about the changes this one is saving, and this one either
  // exits or raises the prompt again.
  const quitAnyway = async () => {
    if (answering === 0) {
      await leaveAnyway(guards(), async () => {
        // Checked again, because a request can arrive during the save.
        if (answering === 0) {
          await answer('confirm_exit');
        }
      });
    }
  };

  return async (): Promise<void> => {
    answering++;
    let deferred = false;
    try {
      const current = guards();
      if (current.some((guard) => guard.has())) {
        // Without this the shell exits once its grace period ends, as it does for a page that never answers.
        await answer('defer_exit');
        deferred = true;
        if (!(await saveBeforeLeaving(current))) {
          await answer('cancel_exit');
          await showToast(unsavedChangesToast('quit', () => void quitAnyway()));
          return;
        }
      }
      await answer('confirm_exit');
    } catch (err) {
      log.catch(err);
      // Once deferred, this page holds changes it could not save: stay, and let the next quit ask again.
      await answer(deferred ? 'cancel_exit' : 'confirm_exit');
    } finally {
      answering--;
    }
  };
};

//
// Copyright 2026 DXOS.org
//

import { useAtomSet, useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useState } from 'react';

import type * as AppUpdate from '@dxos/app-toolkit/AppUpdate';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';

import { SupportNamespace } from '../../namespace.ts';
import { menuCaptionClasses } from './styles.ts';

export type UpdateMenuItemProps = {
  manager: AppUpdate.Manager;
};

type Pending = null | 'check' | 'install' | 'apply';

/** A non-breaking space, which gives an empty caption the height of a line of text. */
const BLANK_CAPTION = '\u00a0';

const percent = (progress?: AppUpdate.Progress) =>
  progress && progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

/**
 * Help-menu entry driven by the platform's update manager: check, then download where that is a separate step,
 * then restart once the update is staged.
 */
export const UpdateMenuItem = ({ manager }: UpdateMenuItemProps) => {
  const { t } = UiHooks.useTranslation(SupportNamespace.key);
  const status = useAtomValue(manager.status);
  const setStatus = useAtomSet(manager.status);

  // A check can resolve faster than a repaint, so the click's own lifetime also marks the item busy.
  const [pending, setPending] = useState<Pending>(null);
  const run = (kind: Exclude<Pending, null>, action: (() => Promise<void>) | undefined) => async () => {
    if (!action) {
      return;
    }
    setPending(kind);
    try {
      await action();
    } catch (error) {
      setStatus({ kind: 'failed', error: error instanceof Error ? error.message : String(error) });
    } finally {
      setPending(null);
    }
  };

  // Nothing to offer on a dev server or a platform without an update channel.
  if (status.kind === 'unsupported' || status.kind === 'dev') {
    return null;
  }

  const busy = pending !== null || status.kind === 'checking' || status.kind === 'downloading';

  const { value, label, icon, onClick, caption } = (() => {
    switch (status.kind) {
      case 'available':
        return {
          value: 'update-download.label',
          label: t('update-download.label'),
          icon: 'ph--download-simple--regular',
          onClick: run('install', manager.install),
          caption: t('update-available.message', { version: status.version }),
        };
      case 'downloading':
        return {
          value: 'update-download.label',
          label: t('update-download.label'),
          icon: 'ph--download-simple--regular',
          caption: t('update-downloading.message', { percent: percent(status.progress) }),
        };
      case 'ready':
        return {
          value: 'update-apply.label',
          label: t('update-restart.label'),
          icon: 'ph--arrow-clockwise--regular',
          onClick: run('apply', manager.apply),
        };
      default: {
        const checking = pending === 'check' || status.kind === 'checking';
        return {
          value: 'update-check.label',
          label: t('update-check.label'),
          icon: 'ph--arrows-clockwise--regular',
          onClick: run('check', manager.check),
          caption: checking
            ? t('update-checking.message')
            : status.kind === 'up-to-date'
              ? t('update-up-to-date.message')
              : status.kind === 'failed'
                ? t('update-failed.message')
                : undefined,
        };
      }
    }
  })();

  return (
    <>
      <Menu.Item
        item={{ value, label, icon }}
        disabled={busy}
        // Stays open so the result of a check or download is visible where it was asked for.
        closeOnSelect={status.kind === 'ready'}
        onClick={onClick ? () => void onClick() : undefined}
      />
      {/* Progress goes in this row and the label stays put, so the open menu keeps its width and height. */}
      <Layout.Flex classNames={menuCaptionClasses}>{caption ?? BLANK_CAPTION}</Layout.Flex>
    </>
  );
};

UpdateMenuItem.displayName = 'UpdateMenuItem';

// Every state with an update to act on; the web skips `available` and goes straight to `ready`.
const PENDING_UPDATE: ReadonlySet<AppUpdate.Status['kind']> = new Set(['available', 'downloading', 'ready']);

const NO_UPDATES = Atom.make<AppUpdate.Status>({ kind: 'unsupported' });

/**
 * True while the platform has an update waiting to be downloaded or applied.
 */
export const useUpdatePending = (manager?: AppUpdate.Manager): boolean =>
  PENDING_UPDATE.has(useAtomValue(manager?.status ?? NO_UPDATES).kind);

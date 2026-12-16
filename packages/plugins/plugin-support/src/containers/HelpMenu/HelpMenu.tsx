//
// Copyright 2026 DXOS.org
//

import { formatDistance, isValid } from 'date-fns';
import React, { useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { getEnvString } from '@dxos/config';
import * as StatusBar from '@dxos/plugin-status-bar/StatusBar';
import { useConfig } from '@dxos/react-client';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import { isTauri } from '@dxos/util';

import { ABOUT_DIALOG, SHORTCUTS_DIALOG } from '../../constants.ts';
import { SupportNamespace } from '../../namespace.ts';
import { downloadUrl } from './download.ts';
import { menuCaptionClasses } from './styles.ts';
import { UpdateMenuItem, useUpdatePending } from './UpdateMenuItem.tsx';

const DOCS_URL = 'https://dxos.org/docs/app-framework/introduction/';
const DISCORD_URL = 'https://dxos.org/discord';
const GITHUB_URL = 'https://github.com/dxos/dxos';

export const HelpMenu = () => {
  const { t } = UiHooks.useTranslation(SupportNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const config = useConfig();
  const updateManager = Hooks.useOptionalCapability(AppCapabilities.UpdateManager);
  const updatePending = useUpdatePending(updateManager);
  const { version, timestamp, commitHash } = config.values.runtime?.app?.build ?? {};
  const releasedAt = timestamp ? new Date(timestamp) : undefined;
  const released = releasedAt && isValid(releasedAt) ? releasedAt : undefined;
  const releaseUrl =
    config.values.runtime?.app?.env?.DX_ENVIRONMENT === 'production'
      ? `${GITHUB_URL}/releases/tag/v${version}` // e.g. v0.8.3-beta.b78990fdd5
      : `${GITHUB_URL}/commit/${commitHash}`;

  const openDialog = useCallback(
    (subject: string) => () => {
      void invokePromise(LayoutOperation.UpdateDialog, { subject });
    },
    [invokePromise],
  );

  // The dashboard on production, the channel's own latest installer elsewhere.
  const downloadHref = downloadUrl(getEnvString(config, 'DX_ENVIRONMENT'));

  return (
    <Menu.Root positioning={{ placement: 'left-end' }}>
      <Menu.Trigger asChild>
        <StatusBar.Item classNames='relative'>
          <Button.Root
            variant='ghost'
            icon='ph--info--regular'
            iconOnly
            label={t(updatePending ? 'help-menu-update.label' : 'help-menu.label')}
          />
          {updatePending && (
            <span
              aria-hidden
              data-testid='help-menu.update-indicator'
              className='pointer-events-none absolute top-1 end-1 size-2 rounded-full bg-accent-bg'
            />
          )}
        </StatusBar.Item>
      </Menu.Trigger>
      <Menu.Content>
        <Menu.Item asChild item={{ value: 'docs.label', label: t('docs.label'), icon: 'ph--book-open--regular' }}>
          <a href={DOCS_URL} target='_blank' rel='noopener noreferrer'>
            <Menu.ItemIcon />
            <Menu.ItemText />
          </a>
        </Menu.Item>
        <Menu.Item
          item={{ value: 'shortcuts.label', label: t('shortcuts.label'), icon: 'ph--keyboard--regular' }}
          onClick={openDialog(SHORTCUTS_DIALOG)}
        />
        <Menu.Separator />
        <Menu.Item
          asChild
          item={{ value: 'discord.label', label: t('discord.label'), icon: 'ph--discord-logo--regular' }}
        >
          <a href={DISCORD_URL} target='_blank' rel='noopener noreferrer'>
            <Menu.ItemIcon />
            <Menu.ItemText />
          </a>
        </Menu.Item>
        <Menu.Item asChild item={{ value: 'github.label', label: t('github.label'), icon: 'ph--github-logo--regular' }}>
          <a href={GITHUB_URL} target='_blank' rel='noopener noreferrer'>
            <Menu.ItemIcon />
            <Menu.ItemText />
          </a>
        </Menu.Item>
        {!isTauri() && (
          <Menu.Item
            asChild
            item={{
              value: 'download-apps.label',
              label: t('download-apps.label'),
              icon: 'ph--download-simple--regular',
            }}
          >
            <a href={downloadHref} target='_blank' rel='noopener noreferrer'>
              <Menu.ItemIcon />
              <Menu.ItemText />
            </a>
          </Menu.Item>
        )}
        <Menu.Separator />
        <Menu.Item
          item={{ value: 'about.label', label: t('about.label'), icon: 'ph--info--regular' }}
          onClick={openDialog(ABOUT_DIALOG)}
        />
        {version && (
          <Layout.Flex column classNames={menuCaptionClasses}>
            {/* Untabbable so opening the menu does not auto-focus it ahead of the items. */}
            <a
              href={releaseUrl}
              target='_blank'
              rel='noopener noreferrer'
              tabIndex={-1}
              className='dx-link-hover font-mono'
            >
              {version}
            </a>
            {released && (
              <span>
                {t('released.message', {
                  released: formatDistance(released, new Date(), { addSuffix: true }),
                })}
              </span>
            )}
          </Layout.Flex>
        )}
        {updateManager && <UpdateMenuItem manager={updateManager} />}
      </Menu.Content>
    </Menu.Root>
  );
};

HelpMenu.displayName = 'HelpMenu';

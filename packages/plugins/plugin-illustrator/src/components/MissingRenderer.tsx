//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';

import { IllustratorNamespace } from '../namespace.ts';

export type MissingRendererProps = {
  /** The name of the plugin that draws the drawing, when it is here and turned off. */
  plugin?: string;
  /** Opens the plugin registry at the plugin; absent when the app has no registry. */
  onFindPlugin?: () => void;
};

/** Shown in place of a drawing that no enabled plugin can draw. */
export const MissingRenderer = ({ plugin, onFindPlugin }: MissingRendererProps) => {
  const { t } = Hooks.useTranslation(IllustratorNamespace.key);
  if (!plugin) {
    return <div className='p-4 text-sm'>{t('unsupported-variant.label')}</div>;
  }

  return (
    <div className='p-4'>
      <Banner.Root valence='info' icon='ph--puzzle-piece--regular'>
        <Banner.Title>{t('renderer-disabled.title', { plugin })}</Banner.Title>
        <Banner.Body>{t('renderer-disabled.message', { plugin })}</Banner.Body>
        {onFindPlugin && (
          <Button.Group>
            <Button.Root variant='primary' onClick={onFindPlugin} data-testid='illustrator.findPlugin'>
              {t('find-plugin.label')}
            </Button.Root>
          </Button.Group>
        )}
      </Banner.Root>
    </div>
  );
};

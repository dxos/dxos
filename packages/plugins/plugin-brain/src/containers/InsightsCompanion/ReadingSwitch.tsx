//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { BrainNamespace } from '../../namespace.ts';

export type ReadingSwitchProps = {
  title: string;
  message: string;
  error?: string;
  enabled: boolean;
  onToggle: () => void;
  /** Reads all of it again; none where that is not offered. */
  onReadAgain?: () => void;
};

/** Says whether the object is read for facts, for everyone in the space, and starts or stops it. */
export const ReadingSwitch = ({ title, message, error, enabled, onToggle, onReadAgain }: ReadingSwitchProps) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const readOnly = ToolkitHooks.useReadOnly();
  if (readOnly) {
    return null;
  }
  return (
    <Panel.Footer>
      <Banner.Root valence={error ? 'error' : 'neutral'} icon='ph--brain--regular'>
        <Banner.Title>{title}</Banner.Title>
        <Banner.Body>{error ?? message}</Banner.Body>
        <Button.Group>
          {enabled && onReadAgain && (
            <Button.Root data-testid='brain.insights.again' onClick={onReadAgain}>
              {t('read-again.button')}
            </Button.Root>
          )}
          <Button.Root variant={enabled ? 'default' : 'primary'} data-testid='brain.facts.toggle' onClick={onToggle}>
            {t(enabled ? 'extract-stop.button' : 'extract-start.button')}
          </Button.Root>
        </Button.Group>
      </Banner.Root>
    </Panel.Footer>
  );
};
